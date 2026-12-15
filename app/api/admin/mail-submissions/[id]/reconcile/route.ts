import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, apiSuccess, validationError } from "@/lib/api/response";
import { requirePlatformAdmin } from "@/lib/auth/platform-admin";
import { createMailProvider } from "@/lib/mail/factory";
import { providerOrderMatchesCard } from "@/lib/mail/provider-admin";
import { mailSubmissionReconcileSchema } from "@/lib/validations/cards";
import { firstZodError } from "@/lib/validations/errors";

export async function POST(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const auth = await requirePlatformAdmin();
    if ("response" in auth) return auth.response;

    const body = await request.json();
    const parsed = mailSubmissionReconcileSchema.safeParse(body);
    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid reconciliation"));
    }

    const admin = createAdminClient();
    const { data: row, error } = await admin
      .from("mail_transactions")
      .select(
        `
        id,
        greeting_card_id,
        provider_id,
        provider_mail_id,
        provider_status_raw,
        provider:mail_providers ( slug )
      `
      )
      .eq("id", context.params.id)
      .maybeSingle();

    if (error) return apiError({ code: "MAIL_REVIEW_ERROR", message: error.message }, 500);
    if (!row) return apiError({ code: "NOT_FOUND", message: "Submission not found" }, 404);

    const status = (row.provider_status_raw ?? "").toLowerCase();
    if (status !== "reserved" && status !== "uncertain") {
      return apiError(
        {
          code: "NOT_REVIEWABLE",
          message: "Only reserved or uncertain submissions can be reconciled.",
        },
        409
      );
    }

    const providerRow = row.provider as { slug?: string } | { slug?: string }[] | null;
    const slug = (Array.isArray(providerRow) ? providerRow[0] : providerRow)?.slug;
    if (slug !== "postgrid" && slug !== "thanksio") {
      return apiError(
        {
          code: "PROVIDER_UNAVAILABLE",
          message: "This submission's provider cannot be queried.",
        },
        409
      );
    }

    const knownId = row.provider_mail_id?.trim() || null;
    if (parsed.data.action === "refresh_status" && !knownId) {
      return apiError(
        {
          code: "MANUAL_INVESTIGATION_REQUIRED",
          message:
            "This reservation has no provider order id. It was not released and it was not resent. Look the order up with the original provider.",
        },
        409
      );
    }

    const requestedId =
      parsed.data.action === "attach_order" ? parsed.data.providerMailId.trim() : knownId;
    if (!requestedId) {
      return apiError(
        { code: "MANUAL_INVESTIGATION_REQUIRED", message: "A provider order id is required." },
        409
      );
    }
    if (knownId && requestedId !== knownId) {
      return apiError(
        {
          code: "ORDER_MISMATCH",
          message: "The entered order id does not match the order already stored on this submission.",
        },
        409
      );
    }

    let statusResult;
    try {
      statusResult = await createMailProvider(slug).getMailStatus(requestedId);
    } catch (providerError) {
      return apiError(
        {
          code: "RECONCILIATION_UNAVAILABLE",
          message:
            providerError instanceof Error
              ? providerError.message.slice(0, 180)
              : "The original provider could not confirm this order. The submission was left unchanged.",
        },
        409
      );
    }

    if (statusResult.providerMailId.trim() !== requestedId) {
      return apiError(
        {
          code: "ORDER_MISMATCH",
          message: "The provider returned a different order id. The submission was left unchanged.",
        },
        409
      );
    }

    if (parsed.data.action === "attach_order") {
      if (!providerOrderMatchesCard(statusResult.raw, row.greeting_card_id)) {
        return apiError(
          {
            code: "ORDER_NOT_LINKED",
            message:
              "The provider order does not reference this greeting card. It was not attached.",
          },
          409
        );
      }
    }

    const { error: updateError } = await admin
      .from("mail_transactions")
      .update({
        provider_mail_id: statusResult.providerMailId,
        provider_status_raw: statusResult.providerStatus,
        response_payload: {
          reconciliation: {
            provider_status: statusResult.providerStatus,
            provider_mail_id: statusResult.providerMailId,
            verified_at: new Date().toISOString(),
          },
        },
      })
      .eq("id", row.id)
      .in("provider_status_raw", ["reserved", "uncertain"]);

    if (updateError) {
      return apiError({ code: "MAIL_REVIEW_ERROR", message: updateError.message }, 500);
    }

    await admin.from("mail_admin_events").insert({
      actor_user_id: auth.user.id,
      action: "reconcile",
      previous_provider: slug,
      requested_provider: slug,
      resulting_provider: slug,
      result: "success",
      mail_transaction_id: row.id,
      evidence: {
        action: parsed.data.action,
        provider_mail_id: statusResult.providerMailId,
        provider_status: statusResult.providerStatus,
        greeting_card_id: row.greeting_card_id,
      },
    });

    return apiSuccess({
      id: row.id,
      providerSlug: slug,
      providerMailId: statusResult.providerMailId,
      providerStatus: statusResult.providerStatus,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Reconciliation failed",
      },
      500
    );
  }
}
