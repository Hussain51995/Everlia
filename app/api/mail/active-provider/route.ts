import { apiError, apiSuccess } from "@/lib/api/response";
import { requireActiveOrganization } from "@/lib/cards/require-org";
import { getMailProvider } from "@/lib/mail/factory";

export async function GET() {
  try {
    const ctx = await requireActiveOrganization();
    if ("response" in ctx) return ctx.response;

    const { provider, environment } = await getMailProvider();

    return apiSuccess({
      slug: provider.slug,
      environment,
      previewNote:
        provider.slug === "thanksio"
          ? "Thanks.io is active. Generate artwork to build Approach A+ placement used for sending."
          : "PostGrid is active. Generate artwork to build Everlia master front/back and PDF.",
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error
            ? error.message
            : "Failed to resolve active mail provider",
      },
      500
    );
  }
}
