import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, apiSuccess, validationError } from "@/lib/api/response";
import { requirePlatformAdmin } from "@/lib/auth/platform-admin";
import { reviewFailureReason } from "@/lib/mail/provider-admin";

const PAGE_SIZE = 20;
const REVIEW_STATES = ["reserved", "uncertain"] as const;

export async function GET(request: Request) {
  try {
    const auth = await requirePlatformAdmin();
    if ("response" in auth) return auth.response;

    const url = new URL(request.url);
    const state = url.searchParams.get("state") ?? "review";
    const provider = url.searchParams.get("provider") ?? "";
    const q = (url.searchParams.get("q") ?? "").trim();
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);

    if (state !== "review" && state !== "reserved" && state !== "uncertain") {
      return validationError("Submission state filter is invalid");
    }
    if (provider && provider !== "postgrid" && provider !== "thanksio") {
      return validationError("Provider filter is invalid");
    }

    const admin = createAdminClient();
    let providerId: string | null = null;
    if (provider) {
      const { data: providerRow } = await admin
        .from("mail_providers")
        .select("id")
        .eq("slug", provider)
        .maybeSingle();
      providerId = providerRow?.id ?? null;
      if (!providerId) {
        return apiSuccess({ submissions: [], page, pageSize: PAGE_SIZE, total: 0 });
      }
    }

    let query = admin
      .from("mail_transactions")
      .select(
        `
        id,
        greeting_card_id,
        provider_mail_id,
        provider_status_raw,
        request_payload,
        response_payload,
        created_at,
        updated_at,
        provider:mail_providers ( slug, name ),
        card:greeting_cards ( campaign_id, campaign_mailing_id )
      `,
        { count: "exact" }
      )
      .in(
        "provider_status_raw",
        state === "review" ? [...REVIEW_STATES] : [state]
      )
      .order("updated_at", { ascending: false });

    if (providerId) query = query.eq("provider_id", providerId);
    if (q) {
      const token = safeSearchToken(q);
      if (!token) return validationError("Search must be an id or provider order id");
      query = isUuid(token)
        ? query.or(`id.eq.${token},greeting_card_id.eq.${token}`)
        : query.eq("provider_mail_id", token);
    }

    const from = (page - 1) * PAGE_SIZE;
    const { data, error, count } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) {
      return apiError({ code: "MAIL_REVIEW_ERROR", message: error.message }, 500);
    }

    return apiSuccess({
      submissions: (data ?? []).map(shapeSubmission),
      page,
      pageSize: PAGE_SIZE,
      total: count ?? 0,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Failed to load submissions",
      },
      500
    );
  }
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function safeSearchToken(value: string): string | null {
  if (isUuid(value) || /^[A-Za-z0-9_-]{1,80}$/.test(value)) return value;
  return null;
}

function shapeSubmission(row: {
  id: string;
  greeting_card_id: string;
  provider_mail_id: string | null;
  provider_status_raw: string | null;
  request_payload: unknown;
  response_payload: unknown;
  created_at: string;
  updated_at: string;
  provider: { slug?: string; name?: string } | { slug?: string; name?: string }[] | null;
  card:
    | { campaign_id?: string | null; campaign_mailing_id?: string | null }
    | { campaign_id?: string | null; campaign_mailing_id?: string | null }[]
    | null;
}) {
  const provider = Array.isArray(row.provider) ? row.provider[0] : row.provider;
  const card = Array.isArray(row.card) ? row.card[0] : row.card;
  const request =
    row.request_payload && typeof row.request_payload === "object"
      ? (row.request_payload as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    greetingCardId: row.greeting_card_id,
    providerSlug: provider?.slug ?? null,
    providerName: provider?.name ?? null,
    providerMailId: row.provider_mail_id,
    state: row.provider_status_raw,
    failureReason: reviewFailureReason(row.provider_status_raw, row.response_payload),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    campaignId:
      (typeof request.campaign_id === "string" ? request.campaign_id : null) ??
      card?.campaign_id ??
      null,
    campaignMailingId:
      (typeof request.campaign_mailing_id === "string"
        ? request.campaign_mailing_id
        : null) ??
      card?.campaign_mailing_id ??
      null,
    manualInvestigationRequired: !row.provider_mail_id,
  };
}
