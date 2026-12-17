import { PostGridRequestError } from "@/lib/mail/providers/postgrid";
import { ThanksIoProviderError } from "@/lib/mail/thanksio-request";

export type ExistingMailSubmission = {
  providerMailId: string | null;
  providerStatusRaw: string | null;
  providerSlug?: string | null;
};

export type SubmissionFailure = {
  outcome: "rejected" | "uncertain";
  providerMailId: string | null;
  retryable: boolean;
};

export class MailNeedsReviewError extends Error {
  readonly unsafeToRetry = true;
  readonly code = "MAIL_NEEDS_REVIEW";

  constructor(message: string) {
    super(message);
    this.name = "MailNeedsReviewError";
  }
}

export class MailAlreadySubmittedError extends Error {
  readonly unsafeToRetry = true;
  readonly code = "MAIL_ALREADY_SUBMITTED";
  readonly providerMailId: string;

  constructor(providerMailId: string) {
    super(
      `This card already has provider order ${providerMailId}. It was not submitted again.`
    );
    this.name = "MailAlreadySubmittedError";
    this.providerMailId = providerMailId;
  }
}

export function isUnsafeMailRetry(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "unsafeToRetry" in error &&
    (error as { unsafeToRetry?: unknown }).unsafeToRetry === true
  );
}

export function classifyExistingMail(
  rows: ExistingMailSubmission[]
):
  | { action: "proceed" }
  | { action: "accepted"; providerMailId: string; providerSlug: string | null }
  | { action: "review"; reason: string; providerSlug: string | null } {
  for (const row of rows) {
    if (row.providerMailId?.trim()) {
      return {
        action: "accepted",
        providerMailId: row.providerMailId.trim(),
        providerSlug: row.providerSlug ?? null,
      };
    }
  }

  for (const row of rows) {
    const status = (row.providerStatusRaw ?? "").trim().toLowerCase();
    if (status === "reserved" || status === "uncertain") {
      return {
        action: "review",
        providerSlug: row.providerSlug ?? null,
        reason:
          status === "uncertain"
            ? "A previous submission may have reached the provider. Automatic retry is blocked until the order is reconciled."
            : "A submission is already reserved for this card. It was not released or sent through another provider.",
      };
    }
  }

  return { action: "proceed" };
}

export function classifySubmissionFailure(
  error: unknown,
  requestSent: boolean
): SubmissionFailure {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "THANKS_IO_NOT_ACTIVATED"
  ) {
    return { outcome: "rejected", providerMailId: null, retryable: false };
  }

  if (error instanceof ThanksIoProviderError || error instanceof PostGridRequestError) {
    if (error.uncertain || error.providerMailId) {
      return {
        outcome: "uncertain",
        providerMailId: error.providerMailId,
        retryable: false,
      };
    }
    return {
      outcome: "rejected",
      providerMailId: null,
      retryable: true,
    };
  }

  if (!requestSent) {
    return { outcome: "rejected", providerMailId: null, retryable: true };
  }

  return { outcome: "uncertain", providerMailId: null, retryable: false };
}
