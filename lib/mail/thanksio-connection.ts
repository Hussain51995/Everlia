import {
  THANKS_IO_API_BASE,
  sanitizeThanksIoError,
} from "@/lib/mail/thanksio-request";

export const THANKS_IO_CONNECTION_OPERATION = "POST /api/v2/estimate/postcard";

export type ThanksIoConnectionResult = {
  ok: boolean;
  code:
    | "NOT_CONFIGURED"
    | "AUTHENTICATED"
    | "AUTH_FAILED"
    | "AUTH_UNCONFIRMED"
    | "VALIDATION_FAILED";
  message: string;
  accountTestMode: boolean | "unverified";
  productionReady: false;
  estimate?: {
    totalCostInCents: number | null;
    coveredByBalance: boolean | null;
  };
};

export function thanksIoCredentialProbeBody(): Record<string, unknown> {
  return {
    size: "4x6",
    front_image_url: "https://cdn.thanks.io/letter-backgrounds/bg0.png",
    message: "Warmly, Jordan Blake.",
    handwriting_style_id: 4,
    recipients: [
      {
        name: "Sample Recipient",
        address: "1 Preview Street",
        city: "Austin",
        province: "TX",
        postal_code: "78701",
        country: "US",
      },
    ],
  };
}

function readValidationMessage(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const errors = (payload as { errors?: unknown }).errors;
  if (!errors || typeof errors !== "object") return null;
  const parts: string[] = [];
  for (const [field, value] of Object.entries(errors as Record<string, unknown>)) {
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
  return parts.length > 0 ? parts.join("; ").slice(0, 240) : null;
}

export async function probeThanksIoCredentials(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<ThanksIoConnectionResult> {
  const apiKey = env.THANKS_IO_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message:
        "THANKS_IO_API_KEY is not configured. Set it on the server only. This estimate check does not switch providers or send mail.",
      accountTestMode: "unverified",
      productionReady: false,
    };
  }

  const body = thanksIoCredentialProbeBody();
  if ("preview" in body) {
    throw new Error("The credential check must not use preview mode.");
  }

  let response: Response;
  try {
    response = await fetchImpl(`${THANKS_IO_API_BASE}/estimate/postcard`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    return {
      ok: false,
      code: "AUTH_UNCONFIRMED",
      message: error instanceof Error ? error.message : "Thanks.io credential check failed",
      accountTestMode: "unverified",
      productionReady: false,
    };
  }

  const payload = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) {
    return {
      ok: false,
      code: "AUTH_FAILED",
      message: "Thanks.io rejected the API key.",
      accountTestMode: "unverified",
      productionReady: false,
    };
  }
  if (!response.ok) {
    const validationDetail = readValidationMessage(payload);
    const safe = sanitizeThanksIoError(response.status, payload);
    const validation = response.status === 400 || response.status === 422;
    return {
      ok: false,
      code: validation ? "VALIDATION_FAILED" : "AUTH_UNCONFIRMED",
      message: validation
        ? `Thanks.io accepted the API key but rejected the estimate payload (${response.status}). ${
            validationDetail ?? safe.message
          }`
        : `Thanks.io responded ${response.status}. ${safe.message}`,
      accountTestMode: "unverified",
      productionReady: false,
    };
  }

  const data =
    payload &&
    typeof payload === "object" &&
    (payload as { data?: unknown }).data &&
    typeof (payload as { data: unknown }).data === "object"
      ? ((payload as { data: Record<string, unknown> }).data as Record<
          string,
          unknown
        >)
      : payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : null;

  const testMode =
    data && typeof data.test_mode === "boolean" ? data.test_mode : "unverified";
  const totalCostInCents =
    data && typeof data.total_cost_in_cents === "number"
      ? data.total_cost_in_cents
      : null;
  const coveredByBalance =
    data && typeof data.covered_by_balance === "boolean"
      ? data.covered_by_balance
      : null;

  return {
    ok: true,
    code: "AUTHENTICATED",
    message:
      "Thanks.io accepted the API key on the estimate endpoint. This does not approve production fulfillment.",
    accountTestMode: testMode,
    productionReady: false,
    estimate: { totalCostInCents, coveredByBalance },
  };
}
