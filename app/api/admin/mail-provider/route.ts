import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, apiSuccess, validationError } from "@/lib/api/response";
import { requirePlatformAdmin } from "@/lib/auth/platform-admin";
import { probeThanksIoCredentials } from "@/lib/mail/thanksio-connection";
import {
  activeExecutionModeLabel,
  connectionTestStatus,
  postgridAdminCard,
  serverSwitchEnvironment,
  switchBlockers,
  thanksIoAdminCard,
  type OperationalMailSlug,
} from "@/lib/mail/provider-admin";
import { mailProviderSwitchSchema } from "@/lib/validations/cards";
import { firstZodError } from "@/lib/validations/errors";

type ActiveConfig = {
  slug: string;
  name: string;
  environment: string;
  executionModeLabel: string;
  updatedAt: string | null;
};

export async function GET() {
  try {
    const auth = await requirePlatformAdmin();
    if ("response" in auth) return auth.response;

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("mail_provider_configs")
      .select(
        `
        environment,
        is_active,
        updated_at,
        provider:mail_providers (
          slug,
          name
        )
      `
      )
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      return apiError({ code: "MAIL_CONFIG_ERROR", message: error.message }, 500);
    }

    const providerRow = data?.provider as
      | { slug?: string; name?: string }
      | { slug?: string; name?: string }[]
      | null;
    const provider = Array.isArray(providerRow) ? providerRow[0] : providerRow;
    const activeSlug = provider?.slug ?? null;
    const environment = data?.environment ?? "test";
    const active: ActiveConfig | null = provider?.slug
      ? {
          slug: provider.slug,
          name: provider.name ?? provider.slug,
          environment,
          executionModeLabel: activeExecutionModeLabel(provider.slug, environment),
          updatedAt: (data?.updated_at as string | null) ?? null,
        }
      : null;

    const { data: thanksProvider } = await admin
      .from("mail_providers")
      .select("slug")
      .eq("slug", "thanksio")
      .maybeSingle();

    const lastSwitch = await readLastSwitch(admin);

    return apiSuccess({
      active,
      providers: [
        postgridAdminCard(activeSlug === "postgrid"),
        thanksIoAdminCard(activeSlug === "thanksio"),
      ],
      connectionTest: connectionTestStatus(),
      schema: {
        thanksIoRegistered: Boolean(thanksProvider),
        atomicSwitchAvailable: lastSwitch.available,
      },
      lastSwitch: lastSwitch.event,
      note: "Select one active provider. Artwork generation and Send Card follow that provider. Test vs live is POSTGRID_MODE / THANKS_IO_MODE in env. Thanks.io Account Test Mode is separate on the Thanks.io dashboard.",
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Failed to load mail providers",
      },
      500
    );
  }
}

export async function POST() {
  try {
    const auth = await requirePlatformAdmin();
    if ("response" in auth) return auth.response;

    const result = await probeThanksIoCredentials();
    if (!result.ok) {
      return apiError(
        { code: result.code, message: result.message },
        result.code === "NOT_CONFIGURED" ? 409 : 502
      );
    }
    return apiSuccess({
      authenticated: true,
      accountTestMode: result.accountTestMode,
      productionReady: result.productionReady,
      estimate: result.estimate ?? null,
      message: result.message,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Thanks.io credential check failed",
      },
      500
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requirePlatformAdmin();
    if ("response" in auth) return auth.response;

    const body = await request.json();
    const parsed = mailProviderSwitchSchema.safeParse(body);
    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid mail provider switch"));
    }

    const slug = parsed.data.provider_slug;
    const blockers = switchBlockers(slug);
    const admin = createAdminClient();
    const previous = await readActiveSlug(admin);

    if (blockers.length > 0 && previous !== slug) {
      await writeSwitchAudit(admin, {
        actorUserId: auth.user.id,
        previous,
        requested: slug,
        resulting: previous,
        result: "rejected",
        failureReason: blockers.join("; "),
      });
      return apiError(
        {
          code: "PROVIDER_NOT_READY",
          message: `Cannot switch to ${slug}. Missing requirements: ${blockers.join("; ")}`,
        },
        409
      );
    }

    const environment = serverSwitchEnvironment(slug);
    const { data, error } = await admin.rpc("switch_active_mail_provider", {
      p_slug: slug,
      p_environment: environment,
    });

    if (error) {
      const current = await readActiveSlug(admin);
      await writeSwitchAudit(admin, {
        actorUserId: auth.user.id,
        previous,
        requested: slug,
        resulting: current,
        result: "failed",
        failureReason: safeDbMessage(error.message),
      });
      const missing =
        /switch_active_mail_provider|schema cache|could not find the function/i.test(
          error.message
        );
      return apiError(
        {
          code: missing ? "MIGRATION_REQUIRED" : "MAIL_SWITCH_FAILED",
          message: missing
            ? "Atomic provider switching is not installed. Apply migration 055. The active provider was not changed."
            : `The switch was rolled back. ${safeDbMessage(error.message)}`,
        },
        missing ? 503 : 409
      );
    }

    const result = data as {
      idempotent?: boolean;
      previous_provider?: string | null;
      requested_provider?: string;
      resulting_provider?: string;
      environment?: string;
    };
    await writeSwitchAudit(admin, {
      actorUserId: auth.user.id,
      previous: result.previous_provider ?? previous,
      requested: slug,
      resulting: result.resulting_provider ?? slug,
      result: "success",
      failureReason: null,
    });

    return apiSuccess({
      idempotent: Boolean(result.idempotent),
      previousProvider: result.previous_provider ?? previous,
      requestedProvider: slug,
      resultingProvider: result.resulting_provider ?? slug,
      environment: result.environment ?? environment,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Failed to switch mail provider",
      },
      500
    );
  }
}

async function readActiveSlug(
  admin: ReturnType<typeof createAdminClient>
): Promise<string | null> {
  const { data } = await admin
    .from("mail_provider_configs")
    .select("provider:mail_providers(slug)")
    .eq("is_active", true)
    .maybeSingle();
  const row = data?.provider as { slug?: string } | { slug?: string }[] | null;
  const provider = Array.isArray(row) ? row[0] : row;
  return provider?.slug ?? null;
}

async function readLastSwitch(admin: ReturnType<typeof createAdminClient>): Promise<{
  available: boolean;
  event: {
    at: string;
    previousProvider: string | null;
    requestedProvider: string | null;
    resultingProvider: string | null;
    result: string;
    actorUserId: string;
  } | null;
}> {
  const { data, error } = await admin
    .from("mail_admin_events")
    .select(
      "created_at, previous_provider, requested_provider, resulting_provider, result, actor_user_id"
    )
    .eq("action", "switch")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) return { available: false, event: null };
  if (!data) return { available: true, event: null };
  return {
    available: true,
    event: {
      at: data.created_at as string,
      previousProvider: (data.previous_provider as string | null) ?? null,
      requestedProvider: (data.requested_provider as string | null) ?? null,
      resultingProvider: (data.resulting_provider as string | null) ?? null,
      result: data.result as string,
      actorUserId: data.actor_user_id as string,
    },
  };
}

async function writeSwitchAudit(
  admin: ReturnType<typeof createAdminClient>,
  input: {
    actorUserId: string;
    previous: string | null;
    requested: OperationalMailSlug;
    resulting: string | null;
    result: "success" | "rejected" | "failed";
    failureReason: string | null;
  }
) {
  await admin.from("mail_admin_events").insert({
    actor_user_id: input.actorUserId,
    action: "switch",
    previous_provider: input.previous,
    requested_provider: input.requested,
    resulting_provider: input.resulting,
    result: input.result,
    failure_reason: input.failureReason,
    evidence: {},
  });
}

function safeDbMessage(message: string): string {
  return message.replace(/sk_[A-Za-z0-9]+/g, "[redacted]").slice(0, 180);
}
