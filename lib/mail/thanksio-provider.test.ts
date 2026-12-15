import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { createMailProvider } from "@/lib/mail/factory";
import { ThanksIoProvider } from "@/lib/mail/providers/thanksio";
import { mapProviderStatus } from "@/lib/mail/status-map";
import { thanksIoConfiguredBlockers } from "@/lib/mail/thanksio-activation";
import {
  planThanksIoBackLayout,
  thanksIoSignOff,
  assertThanksIoQrDestination,
  ThanksIoArtworkError,
} from "@/lib/mail/thanksio-back-layout";
import {
  classifyExistingMail,
  isUnsafeMailRetry,
  MailNeedsReviewError,
} from "@/lib/mail/submission-guard";
import {
  buildThanksIoPostcardBody,
  readAuthorizationTotalCents,
} from "@/lib/mail/thanksio-request";
import { thanksAddressBlockRect, rectsIntersect } from "@/lib/mail/thanksio-artwork";
import type { SendCardInput } from "@/lib/mail/types";
import {
  CONTACT_SEPARATOR_LAYOUT,
  contactSeparatorX,
  defaultDesignConfig,
} from "@/lib/artwork/types";
import { renderThanksIoArtwork } from "@/lib/mail/thanksio-render";
import type { DesignField } from "@/lib/types/cards";

const address = thanksAddressBlockRect();

function content(overrides: Partial<Parameters<typeof planThanksIoBackLayout>[0]> = {}) {
  return {
    organizationName: "Everlia Realty",
    agentName: "Jordan Blake",
    phone: "(555) 010-0142",
    email: "jordan@example.com",
    website: "everlia.example",
    hasLogo: true,
    hasHeadshot: true,
    colors: {
      organization: "#30251F",
      agent: "#30251F",
      detail: "#493B32",
    },
    ...overrides,
  };
}

function cardInput(overrides: Partial<SendCardInput> = {}): SendCardInput {
  return {
    pdfUrl: "https://cdn.example.com/card.pdf",
    frontImageUrl: "https://cdn.example.com/thanksio/front.png",
    backImageUrl: "https://cdn.example.com/thanksio/back.png",
    message: "Warmly, Jordan Blake.",
    to: {
      firstName: "Avery",
      lastName: "Chen",
      addressLine1: "10 Market Street",
      addressLine2: "Apt 2",
      city: "Austin",
      provinceOrState: "TX",
      postalOrZip: "78701",
      countryCode: "US",
    },
    from: {
      firstName: "Jordan",
      lastName: "Blake",
      companyName: "Everlia Realty",
      addressLine1: "1 Main Street",
      city: "Austin",
      provinceOrState: "TX",
      postalOrZip: "78702",
      countryCode: "US",
    },
    metadata: { greeting_card_id: "card-1" },
    ...overrides,
  };
}

describe("Thanks.io registration and activation", () => {
  it("resolves thanksio and postgrid and rejects unimplemented providers", () => {
    expect(createMailProvider("postgrid").slug).toBe("postgrid");
    expect(createMailProvider("thanksio").slug).toBe("thanksio");
    expect(() => createMailProvider("lob")).toThrow(/not implemented/i);
    expect(() => createMailProvider("click2mail")).toThrow(/not implemented/i);
    expect(() => createMailProvider("other")).toThrow(/Unknown mail provider/);
  });

  it("blocks send without THANKS_IO_API_KEY and does not call the network", async () => {
    let called = false;
    const provider = new ThanksIoProvider({
      fetchImpl: async () => {
        called = true;
        return new Response("{}", { status: 200 });
      },
    });
    await expect(provider.sendCard(cardInput())).rejects.toThrow(
      /THANKS_IO_API_KEY is not configured/i
    );
    expect(called).toBe(false);
    expect(thanksIoConfiguredBlockers({})).toEqual([
      "THANKS_IO_API_KEY is not configured",
    ]);
  });
});

describe("Thanks.io Approach A+ layout", () => {
  it("keeps top branding, full-size headshot, and stays outside the address block", async () => {
    const layout = await planThanksIoBackLayout(
      content({
        agentName: "Alexandria Montgomery-Harrington",
        organizationName:
          "Everlia Realty Group of the Greater Northern Lakes District",
        email: "jordan.blake.clientcare@everlia-realty.example",
        website: "https://everlia.example/offices/greater-northern-lakes",
      })
    );

    expect(layout.approach).toBe("A+");
    expect(layout.handwritingReserve).toBeNull();
    expect(layout.boxes.agent_headshot.height).toBe(452);
    expect(layout.boxes.organization_logo.top).toBeLessThan(150);
    expect(layout.boxes.agent_email.top).toBeGreaterThanOrEqual(
      layout.boxes.agent_headshot.top + layout.boxes.agent_headshot.height
    );
    const org = layout.fields.find((field) => field.key === "organization_line");
    expect(org?.maxLines).toBeGreaterThan(0);
    expect(layout.included).toEqual(
      expect.arrayContaining([
        "organization_logo",
        "organization_name",
        "agent_headshot",
        "agent_name",
        "agent_phone",
        "agent_email",
        "everlia_qr",
        "scan_to_connect",
        "powered_by",
      ])
    );
    if (layout.included.includes("agent_website")) {
      expect(layout.limitations).not.toContain(
        expect.stringMatching(/website/i)
      );
    }
    expect(layout.included).not.toContain("handwriting_reserve");
    for (const box of Object.values(layout.boxes)) {
      expect(rectsIntersect(box, address)).toBe(false);
    }
  });

  it("keeps the name beside the headshot and stacks phone/email/website below", async () => {
    const layout = await planThanksIoBackLayout(
      content({
        agentName: "Jordan Blake",
        phone: "+1 (555) 010-0199",
        email: "jordan.blake@example.com",
        website: "https://example.com",
      })
    );
    const name = layout.fields.find((field) => field.key === "sender_name")!;
    const phone = layout.fields.find((field) => field.key === "phone")!;
    const email = layout.fields.find((field) => field.key === "email_address")!;
    const website = layout.fields.find((field) => field.key === "website")!;
    expect(layout.boxes.agent_name.top).toBeLessThan(
      layout.boxes.agent_headshot.top + layout.boxes.agent_headshot.height
    );
    expect(layout.boxes.agent_phone.top).toBeGreaterThanOrEqual(
      layout.boxes.agent_headshot.top + layout.boxes.agent_headshot.height
    );
    expect(phone.x).toBe(email.x);
    expect(email.x).toBe(website.x);
    expect(phone.fontSize).toBe(email.fontSize);
    expect(email.fontSize).toBe(website.fontSize);
    expect(phone.y).toBeLessThan(email.y);
    expect(email.y).toBeLessThan(website.y);
    expect(name.fontSize).toBe(72);
    expect(name.x).toBeGreaterThanOrEqual(
      contactSeparatorX() + CONTACT_SEPARATOR_LAYOUT.width + 40
    );
    expect(name.x).toBeLessThanOrEqual(
      contactSeparatorX() + CONTACT_SEPARATOR_LAYOUT.width + 50
    );
    expect(name.width!).toBeGreaterThanOrEqual(450);
    const { measureCardText } = await import("@/lib/artwork/compose");
    const nameMeasure = await measureCardText({
      text: "Jordan Blake",
      fontSize: name.fontSize!,
      maxWidth: name.width!,
      maxLines: name.maxLines!,
      bold: true,
      lineHeight: name.lineHeight,
    });
    const phoneMeasure = await measureCardText({
      text: "+1 (555) 010-0199",
      fontSize: phone.fontSize!,
      maxWidth: phone.width!,
      maxLines: phone.maxLines!,
      lineHeight: phone.lineHeight,
    });
    expect(nameMeasure.truncated).toBe(false);
    expect(phoneMeasure.truncated).toBe(false);
    expect(nameMeasure.lines.join(" ")).toBe("Jordan Blake");
    expect(phoneMeasure.lines.join(" ")).toContain("010-0199");
  });

  it("wraps hyphenated long names without truncation and stacks phone below the headshot", async () => {
    const layout = await planThanksIoBackLayout(
      content({
        agentName: "Alexandria Montgomery-Harrington",
        phone: "+44 20 7946 0958",
      })
    );
    const name = layout.fields.find((field) => field.key === "sender_name")!;
    const phone = layout.fields.find((field) => field.key === "phone")!;
    const { measureCardText } = await import("@/lib/artwork/compose");
    const nameMeasure = await measureCardText({
      text: "Alexandria Montgomery-Harrington",
      fontSize: name.fontSize!,
      maxWidth: name.width!,
      maxLines: name.maxLines!,
      bold: true,
      lineHeight: name.lineHeight,
    });
    const phoneMeasure = await measureCardText({
      text: "+44 20 7946 0958",
      fontSize: phone.fontSize!,
      maxWidth: phone.width!,
      maxLines: phone.maxLines!,
      lineHeight: phone.lineHeight,
    });
    expect(nameMeasure.truncated).toBe(false);
    expect(phoneMeasure.truncated).toBe(false);
    expect(nameMeasure.lines.join(" ")).toContain("Montgomery-Harrington");
    expect(layout.boxes.agent_phone.top).toBeGreaterThanOrEqual(
      layout.boxes.agent_headshot.top + layout.boxes.agent_headshot.height
    );
  });

  it("supports missing logo, missing headshot, and missing optional contact fields", async () => {
    const missing = await planThanksIoBackLayout(
      content({
        hasLogo: false,
        hasHeadshot: false,
        phone: "",
        email: "",
        website: "",
      })
    );
    expect(missing.included).not.toContain("organization_logo");
    expect(missing.included).not.toContain("agent_headshot");
    expect(missing.included).not.toContain("agent_phone");
    expect(missing.included).toContain("agent_name");
    expect(missing.included).toContain("everlia_qr");
    expect(missing.fields.some((field) => field.key === "company_logo")).toBe(false);
    expect(missing.fields.some((field) => field.key === "profile_image")).toBe(false);
  });

  it("rejects a blank agent name instead of submitting empty artwork", async () => {
    await expect(
      planThanksIoBackLayout(content({ agentName: "   " }))
    ).rejects.toBeInstanceOf(ThanksIoArtworkError);
  });
});

describe("Thanks.io QR and message", () => {
  it("uses the sender name and rejects production preview destinations", () => {
    expect(thanksIoSignOff("Jordan Blake")).toBe("Warmly, Jordan Blake.");
    expect(() => thanksIoSignOff("  ")).toThrow(ThanksIoArtworkError);
    expect(() =>
      assertThanksIoQrDestination(
        "preview-dummy-token",
        "http://localhost:3000/respond/preview-dummy-token",
        true
      )
    ).toThrow(/localhost|preview/i);
    expect(() =>
      assertThanksIoQrDestination(
        "real-token",
        "https://app.everlia.com/respond/real-token",
        true
      )
    ).not.toThrow();
  });
});

describe("Thanks.io request and errors", () => {
  it("builds the documented postcard body without a provider QR or PDF", () => {
    const body = buildThanksIoPostcardBody(cardInput());
    expect(body.size).toBe("4x6");
    expect(body.use_custom_background).toBe(true);
    expect(body.front_image_url).toContain("https://");
    expect(body.custom_background_image).toContain("https://");
    expect(body).not.toHaveProperty("message");
    expect(body).not.toHaveProperty("font_size");
    expect(body.recipients[0]).toMatchObject({
      name: "Avery Chen",
      address: "10 Market Street",
      address2: "Apt 2",
      city: "Austin",
      province: "TX",
      postal_code: "78701",
      country: "US",
    });
    expect(body.return_state).toBe("TX");
    expect(body.return_name).toBe("Everlia Realty");
    expect(body.metadata).toEqual({ greeting_card_id: "card-1" });
    expect(JSON.stringify(body)).not.toContain("qrcode_url");
    const preview = buildThanksIoPostcardBody(cardInput(), { preview: true });
    expect(preview.preview).toBe(true);
    expect(preview).not.toHaveProperty("message");
    expect(preview).not.toHaveProperty("font_size");
    expect(JSON.stringify(preview)).not.toContain("qrcode_url");
    expect(String(preview.front_image_url)).toMatch(/^https:\/\//);
    expect(String(preview.custom_background_image)).toMatch(/^https:\/\//);
    expect(JSON.stringify(body)).not.toContain("card.pdf");
    expect(JSON.stringify(body)).not.toContain("pdf_only_url");
  });

  it("uses omit_message as canonical; empty/whitespace remain preview-only", () => {
    const omitted = buildThanksIoPostcardBody(cardInput(), {
      messageMode: "omit_message",
    });
    expect(omitted).not.toHaveProperty("message");
    expect(omitted).not.toHaveProperty("font_size");

    const empty = buildThanksIoPostcardBody(cardInput(), {
      preview: true,
      messageMode: "empty_message",
    });
    expect(empty.message).toBe("");
    expect(empty).not.toHaveProperty("font_size");

    const whitespace = buildThanksIoPostcardBody(cardInput(), {
      preview: true,
      messageMode: "whitespace_message",
    });
    expect(whitespace.message).toBe(" ");
    expect(whitespace).not.toHaveProperty("font_size");

    const withSignOff = buildThanksIoPostcardBody(cardInput(), {
      messageMode: "sign_off",
    });
    expect(withSignOff.message).toBe("Warmly, Jordan Blake.");
    expect(withSignOff.font_size).toBe("small");

    expect(() =>
      buildThanksIoPostcardBody(cardInput(), { messageMode: "empty_message" })
    ).toThrow(/preview-only/i);
    expect(() =>
      buildThanksIoPostcardBody(cardInput(), {
        messageMode: "whitespace_message",
      })
    ).toThrow(/preview-only/i);
  });

  it("normalizes acceptance, cents, and provider failures", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const provider = new ThanksIoProvider({
      apiKey: "test-key",
      fulfillmentCheck: () => undefined,
      rateLimit: async () => undefined,
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init: init ?? {} });
        const path = String(url);
        if (path.endsWith("/track")) {
          return new Response(JSON.stringify({ id: 99, status: "shipped" }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            id: 42665,
            status: "reviewing",
            authorization_total: 116,
          }),
          { status: 200 }
        );
      },
    });

    const sent = await provider.sendCard(cardInput());
    expect(sent.providerMailId).toBe("42665");
    expect(sent.providerStatus).toBe("reviewing");
    expect(readAuthorizationTotalCents(sent.raw)).toBe(116);
    const body = JSON.parse(String(seen[0]?.init.body));
    expect(body.preview).toBeUndefined();
    expect(body).not.toHaveProperty("message");
    expect(body).not.toHaveProperty("font_size");
    expect(seen[0]?.init.headers).toMatchObject({
      Authorization: "Bearer test-key",
    });

    const status = await provider.getMailStatus("99");
    expect(status.internalStatus).toBe("mailed");

    const tracked = new ThanksIoProvider({
      apiKey: "test-key",
      fulfillmentCheck: () => undefined,
      rateLimit: async () => undefined,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: { id: 42708, order: { status: "Fulfilled" } },
          }),
          { status: 200 }
        ),
    });
    const nested = await tracked.getMailStatus("42708");
    expect(nested.providerMailId).toBe("42708");
    expect(nested.providerStatus).toBe("Fulfilled");
    expect(nested.internalStatus).toBe("mailed");
    expect(mapProviderStatus("thanksio", "delivered")).toBe("delivered");
    expect(mapProviderStatus("postgrid", "completed")).toBe("mailed");
  });

  it("classifies credential, balance, rate-limit, and uncertain failures", async () => {
    async function sendStatus(status: number, payload: unknown) {
      const provider = new ThanksIoProvider({
        apiKey: "secret-key",
        fulfillmentCheck: () => undefined,
        rateLimit: async () => undefined,
        fetchImpl: async () =>
          new Response(JSON.stringify(payload), { status }),
      });
      return provider.sendCard(cardInput());
    }

    await expect(sendStatus(401, { message: "bad key secret-key" })).rejects.toThrow(
      /rejected the API credentials/
    );
    await expect(sendStatus(402, { message: "insufficient balance" })).rejects.toThrow(
      /balance/i
    );
    await expect(sendStatus(429, { message: "slow down" })).rejects.toMatchObject({
      code: "rate_limited",
      retryable: true,
      uncertain: false,
    });
    await expect(sendStatus(500, { message: "unavailable" })).rejects.toMatchObject({
      uncertain: true,
    });
    await expect(sendStatus(200, { ok: true })).rejects.toMatchObject({
      code: "unexpected_response",
      uncertain: true,
    });

    const offline = new ThanksIoProvider({
      apiKey: "secret-key",
      fulfillmentCheck: () => undefined,
      rateLimit: async () => undefined,
      fetchImpl: async () => {
        throw new Error("timeout");
      },
    });
    await expect(offline.sendCard(cardInput())).rejects.toMatchObject({
      code: "network_error",
      uncertain: true,
    });

    const missing = new ThanksIoProvider({
      apiKey: "",
      fulfillmentCheck: () => undefined,
      rateLimit: async () => undefined,
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    await expect(missing.sendCard(cardInput())).rejects.toMatchObject({
      code: "missing_credentials",
    });
  });

  it("does not accept unverified webhooks", async () => {
    let called = false;
    const provider = new ThanksIoProvider({
      apiKey: "secret-key",
      fetchImpl: async () => {
        called = true;
        return new Response("{}", { status: 200 });
      },
    });
    await expect(provider.handleWebhook(new Headers(), "{}")).rejects.toThrow(
      /not accepted/i
    );
    expect(called).toBe(false);
  });
});

describe("submission guard", () => {
  it("separates accepted, uncertain, and rejected outcomes", () => {
    expect(classifyExistingMail([])).toEqual({ action: "proceed" });
    expect(
      classifyExistingMail([
        { providerMailId: null, providerStatusRaw: "rejected" },
      ])
    ).toEqual({ action: "proceed" });
    expect(
      classifyExistingMail([
        { providerMailId: "42665", providerStatusRaw: "reviewing" },
      ]).action
    ).toBe("accepted");
    expect(
      classifyExistingMail([
        { providerMailId: null, providerStatusRaw: "uncertain" },
      ]).action
    ).toBe("review");
    expect(isUnsafeMailRetry(new MailNeedsReviewError("review"))).toBe(true);
    expect(isUnsafeMailRetry(new Error("rejected by provider"))).toBe(false);
  });
});

describe("Thanks.io artwork render", () => {
  it("places the unscaled trim on the documented canvas for design 1", async () => {
    const front: DesignField[] = [
      {
        key: "occasion_heading",
        type: "text",
        x: 120,
        y: 180,
        width: 1500,
        fontSize: 72,
        color: "#30251F",
        maxLines: 1,
      },
    ];
    const rendered = await renderThanksIoArtwork({
      designConfig: defaultDesignConfig(front, [], {
        iconBackground: "#8C5A3C",
        iconForeground: "#FFFFFF",
        qrDark: "#30251F",
        qrLight: "#FFFFFF",
      }),
      frontBackgroundUrl: "/templates/design-1/front.png",
      backBackgroundUrl: "/templates/design-1/back.png",
      fieldValues: {
        occasion_heading: "Happy Birthday",
        sender_name: "Alexandria Montgomery-Harrington",
        organization_line:
          "Everlia Realty Group of the Greater Northern Lakes District",
        phone: "(555) 010-0142",
        email_address: "jordan.blake.clientcare@everlia-realty.example",
        website: "https://everlia.example/offices/greater-northern-lakes",
      },
      qrToken: "preview-dummy-token",
      templateSlug: "design-1",
      productionArtwork: false,
    });
    const frontMeta = await sharp(rendered.frontPng).metadata();
    const backMeta = await sharp(rendered.backPng).metadata();
    expect(frontMeta.width).toBe(1875);
    expect(frontMeta.height).toBe(1275);
    expect(backMeta.width).toBe(1875);
    expect(backMeta.height).toBe(1275);
    expect(rendered.respondUrl).toContain("/respond/preview-dummy-token");
    expect(rendered.layout.included).toContain("agent_phone");
    expect(rendered.layout.included).toContain("agent_email");
  });
});
