import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MailAlreadySubmittedError,
  MailNeedsReviewError,
} from "@/lib/mail/submission-guard";

type AdminClient = SupabaseClient;

export async function reserveMailSubmission(
  admin: AdminClient,
  input: {
    cardId: string;
    providerId: string;
    requestPayload: Record<string, unknown>;
  }
): Promise<string> {
  const { data, error } = await admin
    .from("mail_transactions")
    .insert({
      greeting_card_id: input.cardId,
      provider_id: input.providerId,
      internal_status: "submitted",
      provider_status_raw: "reserved",
      request_payload: input.requestPayload,
    })
    .select("id")
    .single();

  if (error?.code === "23505") {
    const acceptedId = await acceptedOrderId(admin, input.cardId);
    if (acceptedId) throw new MailAlreadySubmittedError(acceptedId);
    throw new MailNeedsReviewError(
      "A submission is already reserved for this card. It was not released or sent through another provider."
    );
  }
  if (error || !data) {
    throw new Error(error?.message ?? "Failed to reserve mail submission");
  }
  return data.id as string;
}

export async function completeMailSubmission(
  admin: AdminClient,
  transactionId: string,
  input: {
    providerMailId: string;
    providerStatusRaw: string;
    requestPayload: Record<string, unknown>;
    responsePayload: unknown;
  }
): Promise<boolean> {
  const { data, error } = await admin
    .from("mail_transactions")
    .update({
      provider_mail_id: input.providerMailId,
      provider_status_raw: input.providerStatusRaw,
      request_payload: input.requestPayload,
      response_payload: input.responsePayload as Record<string, unknown>,
    })
    .eq("id", transactionId)
    .eq("provider_status_raw", "reserved")
    .select("id");

  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

export async function failMailSubmission(
  admin: AdminClient,
  transactionId: string,
  input: {
    outcome: "rejected" | "uncertain";
    providerMailId?: string | null;
    responsePayload?: unknown;
  }
): Promise<void> {
  const update: Record<string, unknown> = {
    provider_status_raw: input.outcome,
  };
  if (input.providerMailId) update.provider_mail_id = input.providerMailId;
  if (input.responsePayload !== undefined) {
    update.response_payload = input.responsePayload;
  }
  const { error } = await admin
    .from("mail_transactions")
    .update(update)
    .eq("id", transactionId)
    .eq("provider_status_raw", "reserved");
  if (error) throw new Error(error.message);
}

async function acceptedOrderId(
  admin: AdminClient,
  cardId: string
): Promise<string | null> {
  try {
    const { data, error } = await admin
      .from("mail_transactions")
      .select("provider_mail_id")
      .eq("greeting_card_id", cardId);
    if (error || !data) return null;
    const row = data.find(
      (item) =>
        item &&
        typeof item === "object" &&
        typeof (item as { provider_mail_id?: unknown }).provider_mail_id === "string" &&
        (item as { provider_mail_id: string }).provider_mail_id.length > 0
    ) as { provider_mail_id: string } | undefined;
    return row?.provider_mail_id ?? null;
  } catch {
    return null;
  }
}
