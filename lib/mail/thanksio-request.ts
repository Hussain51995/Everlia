import type { MailAddress, SendCardInput } from "@/lib/mail/types";

export const THANKS_IO_API_BASE = "https://api.thanks.io/api/v2";

export type ThanksIoFontSize =
  | "auto"
  | "small"
  | "medium"
  | "large"
  | "extralarge";

export const THANKS_IO_DEFAULT_FONT_SIZE: ThanksIoFontSize = "small";

export const THANKS_IO_MESSAGE_MODES = [
  "sign_off",
  "omit_message",
  "empty_message",
  "whitespace_message",
] as const;
export type ThanksIoMessageMode = (typeof THANKS_IO_MESSAGE_MODES)[number];

export const THANKS_IO_CANONICAL_MESSAGE_MODE: ThanksIoMessageMode =
  "omit_message";

export const THANKS_IO_PREVIEW_ONLY_MESSAGE_MODES: readonly ThanksIoMessageMode[] =
  ["empty_message", "whitespace_message"];

export type ThanksIoPostcardBody = {
  size: "4x6";
  front_image_url: string;
  custom_background_image: string;
  use_custom_background: true;
  message?: string;
  font_size?: ThanksIoFontSize;
  preview?: boolean;
  recipients: Array<{
    name: string;
    address: string;
    address2?: string;
    city: string;
    province: string;
    postal_code: string;
    country: string;
  }>;
  return_name: string;
  return_address: string;
  return_address2?: string;
  return_city: string;
  return_state: string;
  return_postal_code: string;
  metadata?: Record<string, string>;
};

export class ThanksIoProviderError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  readonly uncertain: boolean;
  readonly providerMailId: string | null;

  constructor(
    code: string,
    message: string,
    options?: { retryable?: boolean; uncertain?: boolean; providerMailId?: string | null }
  ) {
    super(message);
    this.name = "ThanksIoProviderError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.uncertain = options?.uncertain ?? false;
    this.providerMailId = options?.providerMailId ?? null;
  }
}

function personName(address: MailAddress): string {
  return [address.firstName, address.lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

function httpsImageUrl(value: string | undefined, label: string): string {
  const url = value?.trim() ?? "";
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ThanksIoProviderError(
      "invalid_artwork_url",
      `${label} must be an https URL`
    );
  }
  if (parsed.protocol !== "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") {
    throw new ThanksIoProviderError(
      "invalid_artwork_url",
      `${label} must be a public https URL`
    );
  }
  return url;
}

export function buildThanksIoPostcardBody(
  input: SendCardInput,
  options?: { preview?: boolean; messageMode?: ThanksIoMessageMode }
): ThanksIoPostcardBody {
  const messageMode =
    options?.messageMode ?? THANKS_IO_CANONICAL_MESSAGE_MODE;
  if (
    (THANKS_IO_PREVIEW_ONLY_MESSAGE_MODES as readonly string[]).includes(
      messageMode
    ) &&
    !options?.preview
  ) {
    throw new ThanksIoProviderError(
      "invalid_message_mode",
      "Empty and whitespace Thanks.io message modes are preview-only"
    );
  }

  const trimmed = input.message?.trim() ?? "";
  let message: string | undefined;
  if (messageMode === "omit_message") {
    message = undefined;
  } else if (messageMode === "empty_message") {
    message = "";
  } else if (messageMode === "whitespace_message") {
    message = " ";
  } else {
    message = trimmed;
    if (!message) {
      throw new ThanksIoProviderError(
        "invalid_message",
        "Thanks.io requires a non-empty postcard message"
      );
    }
  }

  const recipientName = personName(input.to);
  if (!recipientName || !input.to.addressLine1.trim() || !input.to.city.trim()) {
    throw new ThanksIoProviderError(
      "invalid_recipient",
      "Thanks.io recipient name and address are incomplete"
    );
  }

  const returnName = input.from.companyName?.trim() || personName(input.from);
  if (!returnName || !input.from.addressLine1.trim()) {
    throw new ThanksIoProviderError(
      "invalid_return_address",
      "Thanks.io return name and address are incomplete"
    );
  }

  const recipient: ThanksIoPostcardBody["recipients"][number] = {
    name: recipientName,
    address: input.to.addressLine1.trim(),
    city: input.to.city.trim(),
    province: input.to.provinceOrState.trim(),
    postal_code: input.to.postalOrZip.trim(),
    country: (input.to.countryCode || "US").trim(),
  };
  if (input.to.addressLine2?.trim()) {
    recipient.address2 = input.to.addressLine2.trim();
  }

  const body: ThanksIoPostcardBody = {
    size: "4x6",
    front_image_url: httpsImageUrl(input.frontImageUrl, "Front artwork"),
    custom_background_image: httpsImageUrl(input.backImageUrl, "Back artwork"),
    use_custom_background: true,
    recipients: [recipient],
    return_name: returnName,
    return_address: input.from.addressLine1.trim(),
    return_city: input.from.city.trim(),
    return_state: input.from.provinceOrState.trim(),
    return_postal_code: input.from.postalOrZip.trim(),
  };
  if (messageMode === "sign_off") {
    body.message = message;
    body.font_size = THANKS_IO_DEFAULT_FONT_SIZE;
  } else if (messageMode !== "omit_message") {
    body.message = message;
  }
  if (input.from.addressLine2?.trim()) {
    body.return_address2 = input.from.addressLine2.trim();
  }
  if (options?.preview) body.preview = true;
  const cardId = input.metadata?.greeting_card_id?.trim();
  if (cardId) body.metadata = { greeting_card_id: cardId };
  return body;
}

export function sanitizeThanksIoRequestPayload(
  body: ThanksIoPostcardBody
): Record<string, unknown> {
  const cloned = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
  const scrub = (value: unknown): unknown => {
    if (typeof value === "string") {
      return value
        .replace(/bearer\s+\S+/gi, "[redacted]")
        .replace(/\btio_[A-Za-z0-9]+/g, "[redacted]")
        .replace(/\bsk_[A-Za-z0-9]+/g, "[redacted]");
    }
    if (Array.isArray(value)) return value.map(scrub);
    if (value && typeof value === "object") {
      const next: Record<string, unknown> = {};
      for (const [key, nested] of Object.entries(
        value as Record<string, unknown>
      )) {
        next[key] = scrub(nested);
      }
      return next;
    }
    return value;
  };
  return scrub(cloned) as Record<string, unknown>;
}

export function readThanksIoValidationMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const errors = (payload as { errors?: unknown }).errors;
  if (!errors || typeof errors !== "object") return null;
  const parts: string[] = [];
  for (const [field, value] of Object.entries(
    errors as Record<string, unknown>
  )) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string" && item.trim()) {
          parts.push(`${field}: ${item.trim()}`);
        }
      }
    } else if (typeof value === "string" && value.trim()) {
      parts.push(`${field}: ${value.trim()}`);
    }
  }
  return parts.length > 0 ? parts.join("; ").slice(0, 400) : null;
}

export function readAuthorizationTotalCents(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const value = (raw as { authorization_total?: unknown }).authorization_total;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return null;
  return value;
}

function readId(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function readStatus(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function readThanksIoOrder(raw: unknown): { id: string; status: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as {
    id?: unknown;
    status?: unknown;
    order?: { id?: unknown; status?: unknown };
    data?: { id?: unknown; order?: { status?: unknown } };
  };
  const id = readId(record.id) ?? readId(record.order?.id) ?? readId(record.data?.id);
  if (!id) return null;
  const status =
    readStatus(record.status) ??
    readStatus(record.order?.status) ??
    readStatus(record.data?.order?.status) ??
    "reviewing";
  return { id, status };
}

export function sanitizeThanksIoError(status: number, body: unknown): ThanksIoProviderError {
  const record =
    body && typeof body === "object"
      ? (body as { message?: unknown; error?: unknown })
      : {};
  const raw =
    typeof record.message === "string"
      ? record.message
      : typeof record.error === "string"
        ? record.error
        : "";
  const cleaned = raw
    .replace(/bearer\s+\S+/gi, "[redacted]")
    .replace(/sk_[A-Za-z0-9]+/g, "[redacted]")
    .slice(0, 280);
  const validationDetail = readThanksIoValidationMessage(body);

  if (status === 401 || status === 403) {
    return new ThanksIoProviderError(
      "invalid_credentials",
      "Thanks.io rejected the API credentials"
    );
  }
  if (status === 429) {
    return new ThanksIoProviderError(
      "rate_limited",
      "Thanks.io rate limit reached",
      { retryable: true }
    );
  }
  if (status === 402 || /insufficient|balance|credit/i.test(cleaned)) {
    return new ThanksIoProviderError(
      "insufficient_balance",
      "Thanks.io account balance is insufficient"
    );
  }
  if (status === 422 || status === 400) {
    const detail = [cleaned, validationDetail].filter(Boolean).join(" — ");
    return new ThanksIoProviderError(
      "invalid_request",
      detail || "Thanks.io rejected the postcard request"
    );
  }
  return new ThanksIoProviderError(
    "provider_error",
    cleaned || "Thanks.io could not complete the request",
    { uncertain: status >= 500 }
  );
}
