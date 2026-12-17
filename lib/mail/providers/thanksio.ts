import type { MailProviderService } from "@/lib/mail/interface";
import { mapProviderStatus } from "@/lib/mail/status-map";
import { assertThanksIoFulfillmentEnabled } from "@/lib/mail/thanksio-activation";
import { acquireThanksIoRateLimit } from "@/lib/mail/thanksio-rate-limit";
import {
  THANKS_IO_API_BASE,
  THANKS_IO_CANONICAL_MESSAGE_MODE,
  ThanksIoProviderError,
  buildThanksIoPostcardBody,
  readThanksIoOrder,
  sanitizeThanksIoError,
} from "@/lib/mail/thanksio-request";
import type {
  MailStatusResult,
  SendCardInput,
  SendCardResult,
  WebhookResult,
} from "@/lib/mail/types";

const REQUEST_TIMEOUT_MS = 20_000;

export type ThanksIoProviderDeps = {
  fetchImpl?: typeof fetch;
  rateLimit?: () => Promise<void>;
  apiKey?: string;
  fulfillmentCheck?: () => void;
};

export class ThanksIoProvider implements MailProviderService {
  readonly slug = "thanksio";

  constructor(private readonly deps: ThanksIoProviderDeps = {}) {}

  async sendCard(input: SendCardInput): Promise<SendCardResult> {
    (this.deps.fulfillmentCheck ?? assertThanksIoFulfillmentEnabled)();
    // Canonical omit_message body. Requires THANKS_IO_API_KEY (active provider).
    const body = buildThanksIoPostcardBody(input, {
      messageMode: THANKS_IO_CANONICAL_MESSAGE_MODE,
    });
    const payload = await this.postJson("/send/postcard", body);
    const order = readThanksIoOrder(payload);
    if (!order) {
      throw new ThanksIoProviderError(
        "unexpected_response",
        "Thanks.io accepted the connection but did not return an order id",
        { uncertain: true }
      );
    }
    return {
      providerMailId: order.id,
      providerStatus: order.status,
      raw: payload,
    };
  }

  async getMailStatus(providerMailId: string): Promise<MailStatusResult> {
    const payload = await this.getJson(`/orders/${encodeURIComponent(providerMailId)}/track`);
    const order = readThanksIoOrder(payload) ?? {
      id: providerMailId,
      status:
        payload && typeof payload === "object" && typeof (payload as { status?: unknown }).status === "string"
          ? (payload as { status: string }).status
          : "processing",
    };
    return {
      providerMailId: order.id,
      providerStatus: order.status,
      internalStatus: mapProviderStatus(this.slug, order.status),
      raw: payload,
    };
  }

  async cancelMail(providerMailId: string): Promise<void> {
    await this.requestJson(
      "PUT",
      `/orders/${encodeURIComponent(providerMailId)}/cancel`,
      undefined
    );
  }

  async handleWebhook(
    _headers: Headers,
    _rawBody: string
  ): Promise<WebhookResult> {
    throw new ThanksIoProviderError(
      "webhook_unverified",
      "Thanks.io webhooks are not accepted. No documented signature scheme is available to verify the payload."
    );
  }

  private apiKey(): string {
    const key = (this.deps.apiKey ?? process.env.THANKS_IO_API_KEY ?? "").trim();
    if (!key) {
      throw new ThanksIoProviderError(
        "missing_credentials",
        "THANKS_IO_API_KEY is not configured"
      );
    }
    return key;
  }

  private async postJson(path: string, body: unknown): Promise<unknown> {
    return this.requestJson("POST", path, body);
  }

  private async getJson(path: string): Promise<unknown> {
    return this.requestJson("GET", path, undefined);
  }

  private async requestJson(method: string, path: string, body: unknown): Promise<unknown> {
    const key = this.apiKey();
    await (this.deps.rateLimit ?? acquireThanksIoRateLimit)();
    const fetchImpl = this.deps.fetchImpl ?? fetch;
    let response: Response;
    try {
      response = await fetchImpl(`${THANKS_IO_API_BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ThanksIoProviderError(
        "network_error",
        "Thanks.io did not respond before the request timed out",
        { uncertain: method === "POST" && path === "/send/postcard" }
      );
    }

    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const error = sanitizeThanksIoError(response.status, payload);
      const order =
        method === "POST" && path === "/send/postcard"
          ? readThanksIoOrder(payload)
          : null;
      if (order) {
        throw new ThanksIoProviderError(
          "ambiguous_acceptance",
          "Thanks.io returned an order id with an error response. The order was not submitted again.",
          { uncertain: true, providerMailId: order.id }
        );
      }
      if ((response.status >= 500 || response.status === 408) && method === "POST") {
        throw new ThanksIoProviderError(error.code, error.message, { uncertain: true });
      }
      throw error;
    }

    if (payload === null) {
      throw new ThanksIoProviderError(
        "unexpected_response",
        "Thanks.io returned an unreadable response",
        { uncertain: method === "POST" && path === "/send/postcard" }
      );
    }
    return payload;
  }
}
