import { describe, expect, it } from "vitest";
import { buildPostGridPostcardBody, PostGridRequestError } from "@/lib/mail/providers/postgrid";
import { ThanksIoProvider } from "@/lib/mail/providers/thanksio";
import {
  classifyExistingMail,
  classifySubmissionFailure,
  isUnsafeMailRetry,
  MailAlreadySubmittedError,
  MailNeedsReviewError,
} from "@/lib/mail/submission-guard";
import {
  completeMailSubmission,
  failMailSubmission,
  reserveMailSubmission,
} from "@/lib/mail/submission-record";
import { ThanksIoProviderError } from "@/lib/mail/thanksio-request";
import {
  providerActivationDecision,
  thanksIoConfiguredBlockers,
  ThanksIoNotActivatedError,
} from "@/lib/mail/thanksio-activation";
import type { SendCardInput } from "@/lib/mail/types";

type Row = {
  id: string;
  greeting_card_id: string;
  provider_id: string;
  provider_status_raw: string;
  provider_mail_id: string | null;
  request_payload: Record<string, unknown>;
};

function memoryAdmin(rows: Row[]) {
  return {
    from() {
      return {
        insert(row: Omit<Row, "id" | "provider_mail_id"> & { provider_mail_id?: string | null }) {
          return {
            select() {
              return {
                async single() {
                  const open = rows.some(
                    (existing) =>
                      existing.greeting_card_id === row.greeting_card_id &&
                      (existing.provider_status_raw === "reserved" ||
                        existing.provider_status_raw === "uncertain")
                  );
                  if (open) {
                    return { data: null, error: { code: "23505", message: "duplicate" } };
                  }
                  const stored: Row = {
                    id: `tx-${rows.length + 1}`,
                    greeting_card_id: row.greeting_card_id,
                    provider_id: row.provider_id,
                    provider_status_raw: row.provider_status_raw,
                    provider_mail_id: row.provider_mail_id ?? null,
                    request_payload: row.request_payload,
                  };
                  rows.push(stored);
                  return { data: stored, error: null };
                },
              };
            },
          };
        },
        update(patch: Partial<Row>) {
          const filters: Array<[keyof Row, string]> = [];
          const chain = {
            eq(column: keyof Row, value: string) {
              filters.push([column, value]);
              return chain;
            },
            async select() {
              const matches = rows.filter((row) =>
                filters.every(([column, value]) => row[column] === value)
              );
              for (const row of matches) Object.assign(row, patch);
              return { data: matches.map((row) => ({ id: row.id })), error: null };
            },
            then(
              resolve: (value: { error: null }) => unknown,
              reject?: (reason: unknown) => unknown
            ) {
              return this.select().then(
                () => resolve({ error: null }),
                reject
              );
            },
          };
          return chain;
        },
      };
    },
  };
}

const cardInput = (): SendCardInput => ({
  pdfUrl: "https://example.com/card.pdf",
  size: "6x4",
  description: "Greeting card",
  to: {
    firstName: "Ada",
    lastName: "Lovelace",
    addressLine1: "1 Main St",
    city: "New York",
    provinceOrState: "NY",
    postalOrZip: "10001",
    countryCode: "US",
  },
  from: {
    firstName: "Grace",
    lastName: "Hopper",
    addressLine1: "2 Main St",
    city: "New York",
    provinceOrState: "NY",
    postalOrZip: "10001",
    countryCode: "US",
  },
});

describe("shared submission identity", () => {
  it("keeps an accepted mailing on its stored provider", () => {
    const decision = classifyExistingMail([
      {
        providerMailId: "pg_123",
        providerStatusRaw: "ready",
        providerSlug: "postgrid",
      },
    ]);
    expect(decision).toEqual({
      action: "accepted",
      providerMailId: "pg_123",
      providerSlug: "postgrid",
    });
  });

  it("does not release a reserved or uncertain mailing when the active provider changes", () => {
    for (const status of ["reserved", "uncertain"]) {
      const decision = classifyExistingMail([
        {
          providerMailId: null,
          providerStatusRaw: status,
          providerSlug: "postgrid",
        },
      ]);
      expect(decision.action).toBe("review");
      if (decision.action === "review") {
        expect(decision.providerSlug).toBe("postgrid");
      }
    }
  });

  it("allows a definitive rejection to be attempted again and a new card to mail separately", async () => {
    const rows: Row[] = [];
    const admin = memoryAdmin(rows) as never;
    expect(
      classifyExistingMail([
        { providerMailId: null, providerStatusRaw: "rejected", providerSlug: "postgrid" },
      ]).action
    ).toBe("proceed");

    const first = await reserveMailSubmission(admin, {
      cardId: "card-1",
      providerId: "provider-postgrid",
      requestPayload: { provider: "postgrid", campaign_mailing_id: "mailing-1" },
    });
    await expect(
      Promise.all([
        reserveMailSubmission(admin, {
          cardId: "card-1",
          providerId: "provider-postgrid",
          requestPayload: { provider: "postgrid" },
        }),
        reserveMailSubmission(admin, {
          cardId: "card-1",
          providerId: "provider-thanksio",
          requestPayload: { provider: "thanksio" },
        }),
      ])
    ).rejects.toBeInstanceOf(MailNeedsReviewError);
    const repeat = await reserveMailSubmission(admin, {
      cardId: "card-2",
      providerId: "provider-thanksio",
      requestPayload: { provider: "thanksio", campaign_mailing_id: "mailing-2" },
    });

    expect(first).not.toBe(repeat);

    const accepted = {
      from() {
        return {
          insert() {
            return {
              select() {
                return {
                  async single() {
                    return { data: null, error: { code: "23505", message: "duplicate" } };
                  },
                };
              },
            };
          },
          select() {
            return {
              eq() {
                return Promise.resolve({
                  data: [{ provider_mail_id: "order-9" }],
                  error: null,
                });
              },
            };
          },
        };
      },
    };
    await expect(
      reserveMailSubmission(accepted as never, {
        cardId: "card-accepted",
        providerId: "provider-thanksio",
        requestPayload: { provider: "thanksio" },
      })
    ).rejects.toBeInstanceOf(MailAlreadySubmittedError);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.provider_id).toBe("provider-postgrid");
  });

  it("keeps a crash before the provider call and a crash after acceptance from being resent", async () => {
    const rows: Row[] = [];
    const admin = memoryAdmin(rows) as never;
    await reserveMailSubmission(admin, {
      cardId: "card-crash",
      providerId: "provider-postgrid",
      requestPayload: { provider: "postgrid" },
    });
    expect(
      classifyExistingMail([
        {
          providerMailId: rows[0]?.provider_mail_id ?? null,
          providerStatusRaw: rows[0]?.provider_status_raw ?? null,
          providerSlug: "postgrid",
        },
      ]).action
    ).toBe("review");

    const saved = await completeMailSubmission(admin, rows[0]!.id, {
      providerMailId: "pg_accepted",
      providerStatusRaw: "ready",
      requestPayload: { provider: "postgrid" },
      responsePayload: { id: "pg_accepted" },
    });
    expect(saved).toBe(true);
    expect(rows[0]?.provider_id).toBe("provider-postgrid");
    expect(
      classifyExistingMail([
        {
          providerMailId: rows[0]?.provider_mail_id ?? null,
          providerStatusRaw: rows[0]?.provider_status_raw ?? null,
          providerSlug: "postgrid",
        },
      ])
    ).toMatchObject({ action: "accepted", providerSlug: "postgrid" });
  });

  it("stores an accepted order id when the status update fails", async () => {
    const rows: Row[] = [];
    const admin = memoryAdmin(rows) as never;
    const id = await reserveMailSubmission(admin, {
      cardId: "card-save",
      providerId: "provider-thanksio",
      requestPayload: { provider: "thanksio" },
    });
    await failMailSubmission(admin, id, {
      outcome: "uncertain",
      providerMailId: "42665",
      responsePayload: { id: 42665 },
    });
    expect(rows[0]).toMatchObject({
      provider_id: "provider-thanksio",
      provider_status_raw: "uncertain",
      provider_mail_id: "42665",
    });
    expect(
      classifyExistingMail([
        {
          providerMailId: "42665",
          providerStatusRaw: "uncertain",
          providerSlug: "thanksio",
        },
      ]).action
    ).toBe("accepted");
    expect(isUnsafeMailRetry(new MailNeedsReviewError("review"))).toBe(true);
  });
});

describe("provider error classification", () => {
  it("treats an error body that contains an order id as uncertain", () => {
    const error = new ThanksIoProviderError("ambiguous_acceptance", "accepted with an error", {
      uncertain: true,
      providerMailId: "42665",
    });
    expect(classifySubmissionFailure(error, true)).toEqual({
      outcome: "uncertain",
      providerMailId: "42665",
      retryable: false,
    });
    expect(
      classifySubmissionFailure(
        new PostGridRequestError("timeout", { status: 500, uncertain: true }),
        true
      ).outcome
    ).toBe("uncertain");
    expect(
      classifySubmissionFailure(
        new PostGridRequestError("invalid", { status: 422, uncertain: false }),
        true
      )
    ).toMatchObject({ outcome: "rejected", providerMailId: null });
    expect(
      classifySubmissionFailure(new ThanksIoNotActivatedError(["blocked"]), false)
    ).toMatchObject({ outcome: "rejected", retryable: false });
    expect(classifySubmissionFailure(new Error("artwork"), false).outcome).toBe("rejected");
    expect(classifySubmissionFailure(new Error("unknown after send"), true).outcome).toBe(
      "uncertain"
    );
  });

  it("keeps an order id from a Thanks.io error response and does not call the network for an unauthorized preview", async () => {
    let calls = 0;
    const provider = new ThanksIoProvider({
      apiKey: "secret",
      fulfillmentCheck: () => {},
      rateLimit: async () => {},
      fetchImpl: async () => {
        calls += 1;
        return new Response(JSON.stringify({ id: 42665, message: "invalid" }), {
          status: 422,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    const thanksInput = {
      ...cardInput(),
      frontImageUrl: "https://example.com/front.png",
      backImageUrl: "https://example.com/back.png",
      message: "Warmly, Grace.",
    };
    await expect(provider.sendCard(thanksInput)).rejects.toMatchObject({
      uncertain: true,
      providerMailId: "42665",
    });
    expect(calls).toBe(1);

    const limited = new ThanksIoProvider({
      apiKey: "secret",
      fulfillmentCheck: () => {},
      rateLimit: async () => {},
      fetchImpl: async () =>
        new Response(JSON.stringify({ message: "slow down" }), { status: 429 }),
    });
    await expect(limited.sendCard(thanksInput)).rejects.toMatchObject({
      uncertain: false,
      retryable: true,
      providerMailId: null,
    });
  });

  it("keeps the PostGrid postcard body on the PDF", () => {
    const body = buildPostGridPostcardBody(cardInput());
    expect(body.pdf).toBe("https://example.com/card.pdf");
    expect(body.size).toBe("6x4");
    expect(body).not.toHaveProperty("front_image_url");
    expect(body).not.toHaveProperty("message");
  });

  it("activates Thanks.io when the API key is set (same bar as PostGrid)", async () => {
    const saved = process.env.THANKS_IO_API_KEY;
    delete process.env.THANKS_IO_API_KEY;
    try {
      const provider = new ThanksIoProvider({
        apiKey: "secret",
        fetchImpl: async () => {
          throw new Error("network must not be called");
        },
      });
      await expect(provider.sendCard(cardInput())).rejects.toBeInstanceOf(
        ThanksIoNotActivatedError
      );
    } finally {
      if (saved === undefined) delete process.env.THANKS_IO_API_KEY;
      else process.env.THANKS_IO_API_KEY = saved;
    }

    expect(thanksIoConfiguredBlockers({ THANKS_IO_API_KEY: "secret" })).toEqual(
      []
    );
    expect(providerActivationDecision("thanksio", {})).toMatchObject({
      ok: false,
      code: "PROVIDER_NOT_ACTIVATED",
    });
    expect(
      providerActivationDecision("thanksio", { THANKS_IO_API_KEY: "secret" })
    ).toEqual({ ok: true });
    expect(providerActivationDecision("postgrid", {})).toEqual({ ok: true });
    expect(providerActivationDecision("lob", {})).toMatchObject({
      ok: false,
      code: "PROVIDER_NOT_OPERATIONAL",
    });
  });
});
