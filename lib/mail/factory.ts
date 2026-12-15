import { createAdminClient } from "@/lib/supabase/admin";
import type { MailProviderService } from "@/lib/mail/interface";
import { PostGridProvider } from "@/lib/mail/providers/postgrid";
import { ThanksIoProvider } from "@/lib/mail/providers/thanksio";

export function createMailProvider(slug: string): MailProviderService {
  switch (slug) {
    case "postgrid":
      return new PostGridProvider();
    case "thanksio":
      return new ThanksIoProvider();
    case "lob":
      throw new Error("Lob provider is not implemented yet");
    case "click2mail":
      throw new Error("Click2Mail provider is not implemented yet");
    default:
      throw new Error(`Unknown mail provider: ${slug}`);
  }
}

function environmentForSlug(slug: string): string {
  if (slug === "thanksio") {
    return process.env.THANKS_IO_MODE === "live" ? "live" : "test";
  }
  return process.env.POSTGRID_MODE === "live" ? "live" : "test";
}

export async function getMailProvider(
  forcedSlug?: string
): Promise<{ provider: MailProviderService; providerId: string | null; environment: string }> {
  if (forcedSlug) {
    return {
      provider: createMailProvider(forcedSlug),
      providerId: null,
      environment: environmentForSlug(forcedSlug),
    };
  }

  try {
    const admin = createAdminClient();
    const { data: config } = await admin
      .from("mail_provider_configs")
      .select(
        `
        id,
        environment,
        provider_id,
        provider:mail_providers (
          id,
          slug,
          name,
          is_active
        )
      `
      )
      .eq("is_active", true)
      .maybeSingle();

    const providerRow = config?.provider as
      | { id: string; slug: string; name: string; is_active: boolean }
      | { id: string; slug: string; name: string; is_active: boolean }[]
      | null
      | undefined;

    const provider =
      Array.isArray(providerRow) ? providerRow[0] : providerRow;

    if (provider?.slug) {
      return {
        provider: createMailProvider(provider.slug),
        providerId: provider.id,
        environment: config?.environment ?? "test",
      };
    }
  } catch {
  }

  const slug = process.env.MAIL_PROVIDER || "postgrid";
  return {
    provider: createMailProvider(slug),
    providerId: null,
    environment: environmentForSlug(slug),
  };
}

export async function resolveProviderId(slug: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("mail_providers")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  return data?.id ?? null;
}
