import { describe, expect, it, vi } from "vitest";
import { measureCardText } from "@/lib/artwork/compose";
import {
  CONTACT_SEPARATOR_LAYOUT,
  contactSeparatorX,
} from "@/lib/artwork/types";
import { ThanksIoProvider } from "@/lib/mail/providers/thanksio";
import {
  planThanksIoBackLayout,
  ThanksIoArtworkError,
} from "@/lib/mail/thanksio-back-layout";
import {
  THANKS_POSTCARD_4X6,
  rectsIntersect,
  thanksAddressBlockRect,
} from "@/lib/mail/thanksio-artwork";
import {
  THANKS_IO_CANONICAL_MESSAGE_MODE,
  buildThanksIoPostcardBody,
  sanitizeThanksIoRequestPayload,
} from "@/lib/mail/thanksio-request";
import { thanksIoConfiguredBlockers } from "@/lib/mail/thanksio-activation";
import {
  classifyExistingMail,
  isUnsafeMailRetry,
} from "@/lib/mail/submission-guard";
import { mapProviderStatus } from "@/lib/mail/status-map";
import type { SendCardInput } from "@/lib/mail/types";

const address = thanksAddressBlockRect();

function content(
  overrides: Partial<Parameters<typeof planThanksIoBackLayout>[0]> = {}
) {
  return {
    organizationName: "Everlia Preview Realty",
    agentName: "Jordan Blake",
    phone: "+1 (555) 010-0199",
    email: "jordan.blake@example.com",
    website: "https://example.com",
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
    pdfUrl: "https://example.com/card.pdf",
    frontImageUrl: "https://example.com/front.png",
    backImageUrl: "https://example.com/back.png",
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
      addressLine1: "200 Congress Ave",
      city: "Austin",
      provinceOrState: "TX",
      postalOrZip: "78701",
      countryCode: "US",
    },
    metadata: { greeting_card_id: "card-1" },
    ...overrides,
  };
}

describe("Phase 5C — Approach A+ layout", () => {
  it("keeps Jordan Blake at the preferred 72px size with separator padding", async () => {
    const layout = await planThanksIoBackLayout(content());
    const name = layout.fields.find((field) => field.key === "sender_name")!;
    expect(layout.approach).toBe("A+");
    expect(layout.handwritingReserve).toBeNull();
    expect(name.fontSize).toBe(72);
    expect(name.x).toBe(
      contactSeparatorX() + CONTACT_SEPARATOR_LAYOUT.width + 45
    );
    expect(layout.boxes.agent_headshot.height).toBe(452);
    for (const box of Object.values(layout.boxes)) {
      expect(rectsIntersect(box, address)).toBe(false);
    }
  });

  it("stacks phone → email → website under the headshot without clipping", async () => {
    const layout = await planThanksIoBackLayout(content());
    const phone = layout.fields.find((field) => field.key === "phone")!;
    const email = layout.fields.find((field) => field.key === "email_address")!;
    const website = layout.fields.find((field) => field.key === "website")!;
    expect(phone.y).toBeLessThan(email.y);
    expect(email.y).toBeLessThan(website.y);
    expect(phone.x).toBe(email.x);
    expect(email.x).toBe(website.x);
    expect(layout.boxes.agent_phone.top).toBeGreaterThanOrEqual(
      layout.boxes.agent_headshot.top + layout.boxes.agent_headshot.height
    );
    for (const field of [phone, email, website]) {
      const measured = await measureCardText({
        text:
          field.key === "phone"
            ? "+1 (555) 010-0199"
            : field.key === "email_address"
              ? "jordan.blake@example.com"
              : "https://example.com",
        fontSize: field.fontSize!,
        maxWidth: field.width!,
        maxLines: field.maxLines!,
        lineHeight: field.lineHeight,
        unbroken: field.key !== "phone",
      });
      expect(measured.truncated).toBe(false);
    }
  });

  it("wraps long hyphenated names and fits international phones without truncation", async () => {
    const layout = await planThanksIoBackLayout(
      content({
        agentName: "Alexandria Montgomery-Harrington",
        phone: "+44 20 7946 0958",
        email: "alexandria.montgomery-harrington@everlia-realty.example",
        website: "https://everlia.example/offices/greater-northern-lakes",
      })
    );
    const name = layout.fields.find((field) => field.key === "sender_name")!;
    const phone = layout.fields.find((field) => field.key === "phone")!;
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
    expect((name.fontSize ?? 0) <= 72).toBe(true);
  });

  it("supports missing logo, headshot, and optional contact fields", async () => {
    const layout = await planThanksIoBackLayout(
      content({
        hasLogo: false,
        hasHeadshot: false,
        phone: "",
        email: "",
        website: "",
      })
    );
    expect(layout.included).toContain("agent_name");
    expect(layout.included).toContain("everlia_qr");
    expect(layout.included).not.toContain("organization_logo");
    expect(layout.included).not.toContain("agent_headshot");
    expect(layout.included).not.toContain("agent_phone");
  });

  it("rejects blank agent names instead of emitting empty artwork", async () => {
    await expect(
      planThanksIoBackLayout(content({ agentName: "   " }))
    ).rejects.toBeInstanceOf(ThanksIoArtworkError);
  });
});

describe("Phase 5C — no-handwriting request configuration", () => {
  it("documents the sanitized omit_message payload as canonical", () => {
    expect(THANKS_IO_CANONICAL_MESSAGE_MODE).toBe("omit_message");
    const body = buildThanksIoPostcardBody(cardInput());
    const sanitized = sanitizeThanksIoRequestPayload(body);
    expect(sanitized).not.toHaveProperty("message");
    expect(sanitized).not.toHaveProperty("font_size");
    expect(sanitized).not.toHaveProperty("qrcode_url");
    expect(sanitized.size).toBe("4x6");
    expect(sanitized.use_custom_background).toBe(true);
    expect(sanitized.preview).toBeUndefined();
  });

  it("sendCard posts omit_message and never injects a Warmly sign-off", async () => {
    let posted: Record<string, unknown> | null = null;
    const provider = new ThanksIoProvider({
      apiKey: "test-key",
      fulfillmentCheck: () => undefined,
      rateLimit: async () => undefined,
      fetchImpl: async (_url, init) => {
        posted = JSON.parse(String(init?.body));
        return new Response(
          JSON.stringify({ id: 9001, status: "reviewing" }),
          { status: 200 }
        );
      },
    });
    await provider.sendCard(cardInput({ message: "Warmly, Jordan Blake." }));
    expect(posted).not.toBeNull();
    expect(posted).not.toHaveProperty("message");
    expect(posted).not.toHaveProperty("font_size");
    expect(JSON.stringify(posted)).not.toMatch(/Warmly/i);
  });

  it("treats Thanks.io as configured when the API key is set", () => {
    expect(
      thanksIoConfiguredBlockers({
        THANKS_IO_API_KEY: "k",
      })
    ).toEqual([]);
    expect(thanksIoConfiguredBlockers({})).toEqual([
      "THANKS_IO_API_KEY is not configured",
    ]);
  });
});

describe("Phase 5C — provider lifecycle and PostGrid isolation", () => {
  it("blocks cross-provider retry of reserved or accepted mail", () => {
    const reserved = classifyExistingMail([
      {
        providerMailId: null,
        providerStatusRaw: "reserved",
        providerSlug: "thanksio",
      },
    ]);
    expect(reserved).toEqual({
      action: "review",
      providerSlug: "thanksio",
      reason: expect.stringMatching(/already reserved/i),
    });

    const accepted = classifyExistingMail([
      {
        providerMailId: "42665",
        providerStatusRaw: "submitted",
        providerSlug: "thanksio",
      },
    ]);
    expect(accepted).toEqual({
      action: "accepted",
      providerMailId: "42665",
      providerSlug: "thanksio",
    });

    expect(isUnsafeMailRetry({ unsafeToRetry: true })).toBe(true);
  });

  it("maps Thanks.io and PostGrid statuses independently", () => {
    expect(mapProviderStatus("thanksio", "shipped")).toBe("mailed");
    expect(mapProviderStatus("thanksio", "delivered")).toBe("delivered");
    expect(mapProviderStatus("postgrid", "completed")).toBe("mailed");
    expect(mapProviderStatus("postgrid", "ready")).toBe("processing");
  });

  it("documents the postal exclusion geometry used by Approach A+", () => {
    expect(THANKS_POSTCARD_4X6.widthPx).toBe(1875);
    expect(THANKS_POSTCARD_4X6.heightPx).toBe(1275);
    expect(address).toEqual({
      left: 808,
      top: 495,
      width: 1067,
      height: 780,
    });
    expect(THANKS_POSTCARD_4X6.handwritingReserve.active).toBe(false);
  });
});

describe("Phase 5C — shared renderer contract", () => {
  it("exposes the production Thanks.io renderer", async () => {
    const render = await import("@/lib/mail/thanksio-render");
    expect(typeof render.renderThanksIoArtwork).toBe("function");
  });

  it("does not call the network when the API key env is missing", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("network must not be called");
    });
    const provider = new ThanksIoProvider({
      apiKey: "secret",
      fetchImpl,
    });
    await expect(provider.sendCard(cardInput())).rejects.toThrow(
      /THANKS_IO_API_KEY is not configured/i
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
