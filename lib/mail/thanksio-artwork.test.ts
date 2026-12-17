import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  EVERLIA_TRIM_PX,
  THANKS_POSTCARD_4X6,
  extractPlacedTrim,
  mapTrimRectToThanksCanvas,
  placeTrimOnMirroredBackground,
  placeTrimWithEdgeBleed,
  planApproachAPlusBack,
  rectInside,
  rectsIntersect,
  stretchTrimToThanksPage,
  thanksAddressBlockRect,
  thanksBleedPadding,
  thanksProviderQrRect,
  thanksSafeRect,
} from "@/lib/mail/thanksio-artwork";

describe("Thanks.io 4x6 artwork placement", () => {
  it("matches the documented upload size and zones", () => {
    expect(THANKS_POSTCARD_4X6.widthPx).toBe(1875);
    expect(THANKS_POSTCARD_4X6.heightPx).toBe(1275);
    expect(THANKS_POSTCARD_4X6.bleedPx).toBe(37);
    expect(THANKS_POSTCARD_4X6.safeInsetPx).toBe(60);

    const address = thanksAddressBlockRect();
    expect(address).toEqual({ left: 808, top: 495, width: 1067, height: 780 });

    const qr = thanksProviderQrRect();
    expect(qr).toEqual({ left: 1435, top: 0, width: 440, height: 455 });
  });

  it("pads the trim into the bleed without scaling", async () => {
    const pad = thanksBleedPadding();
    expect(pad).toEqual({ left: 37, top: 37, right: 38, bottom: 38 });

    const trim = await sharp({
      create: {
        width: EVERLIA_TRIM_PX.width,
        height: EVERLIA_TRIM_PX.height,
        channels: 3,
        background: { r: 12, g: 80, b: 140 },
      },
    })
      .png()
      .toBuffer();

    const placed = await placeTrimWithEdgeBleed(trim);
    const meta = await sharp(placed).metadata();
    expect(meta.width).toBe(1875);
    expect(meta.height).toBe(1275);

    const inner = await extractPlacedTrim(placed);
    const [a, b] = await Promise.all([
      sharp(trim).raw().toBuffer(),
      sharp(inner).raw().toBuffer(),
    ]);
    expect(Buffer.compare(a, b)).toBe(0);
  });

  it("does not treat the full-page stretch as the same image", async () => {
    const trim = await sharp({
      create: {
        width: EVERLIA_TRIM_PX.width,
        height: EVERLIA_TRIM_PX.height,
        channels: 3,
        background: { r: 200, g: 40, b: 40 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 200,
              height: 200,
              channels: 3,
              background: { r: 0, g: 0, b: 0 },
            },
          })
            .png()
            .toBuffer(),
          left: 80,
          top: 120,
        },
      ])
      .png()
      .toBuffer();

    const placed = await placeTrimWithEdgeBleed(trim);
    const stretched = await stretchTrimToThanksPage(trim);
    const [a, b] = await Promise.all([
      sharp(placed).raw().toBuffer(),
      sharp(stretched).raw().toBuffer(),
    ]);
    expect(Buffer.compare(a, b)).not.toBe(0);
  });

  it("keeps the front text block inside the safe zone", () => {
    const heading = mapTrimRectToThanksCanvas(80, 120, 820, 193);
    const message = mapTrimRectToThanksCanvas(80, 460, 800, 378);
    const safe = thanksSafeRect();

    expect(rectInside(heading, safe)).toBe(true);
    expect(rectInside(message, safe)).toBe(true);
    expect(heading.left).toBeGreaterThan(THANKS_POSTCARD_4X6.bleedPx);
    expect(message.top).toBeGreaterThan(THANKS_POSTCARD_4X6.bleedPx);
  });

  it("mirrors the background into the bleed and leaves the trim unchanged", async () => {
    const composed = await sharp({
      create: {
        width: 1800,
        height: 1200,
        channels: 3,
        background: { r: 10, g: 20, b: 30 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 40,
              height: 40,
              channels: 3,
              background: { r: 255, g: 255, b: 255 },
            },
          })
            .png()
            .toBuffer(),
          left: 80,
          top: 1160,
        },
      ])
      .png()
      .toBuffer();

    const background = await sharp({
      create: {
        width: 1800,
        height: 1200,
        channels: 3,
        background: { r: 10, g: 80, b: 40 },
      },
    })
      .png()
      .toBuffer();

    const placed = await placeTrimOnMirroredBackground({
      composedTrim: composed,
      backgroundTrim: background,
    });
    const inner = await extractPlacedTrim(placed);
    const [a, b] = await Promise.all([
      sharp(composed).raw().toBuffer(),
      sharp(inner).raw().toBuffer(),
    ]);
    expect(Buffer.compare(a, b)).toBe(0);

    const edgeCopy = await placeTrimWithEdgeBleed(composed);
    const [mirroredRaw, copiedRaw] = await Promise.all([
      sharp(placed).raw().toBuffer(),
      sharp(edgeCopy).raw().toBuffer(),
    ]);
    expect(Buffer.compare(mirroredRaw, copiedRaw)).not.toBe(0);
  });

  it("keeps priority branding and marks only documented collisions as covered", () => {
    const plan = planApproachAPlusBack();
    const byId = Object.fromEntries(plan.elements.map((item) => [item.id, item.action]));
    expect(byId.organization_logo).toBe("kept");
    expect(byId.organization_name).toBe("constrained");
    expect(byId.agent_headshot).toBe("kept");
    expect(byId.agent_name).toBe("kept");
    expect(byId.agent_phone).toBe("kept");
    expect(byId.everlia_qr).toBe("kept");
    expect(byId.agent_email).toBe("covered");
    expect(byId.agent_website).toBe("covered");
    expect(byId.powered_by).toBe("covered");
    expect(plan.handwritingPlacement).toBe("unknown");
    expect(plan.freeBand.width).toBeGreaterThan(500);
    expect(plan.freeBand.height).toBeGreaterThan(200);
  });

  it("finds the back collisions used by the preview", () => {
    const address = thanksAddressBlockRect();
    const qr = thanksProviderQrRect();
    const everliaQr = mapTrimRectToThanksCanvas(80, 996, 160, 160);
    const headshot = mapTrimRectToThanksCanvas(110, 210, 452, 452);
    const email = mapTrimRectToThanksCanvas(660, 446, 1000, 40);
    const website = mapTrimRectToThanksCanvas(660, 526, 1000, 40);

    expect(rectsIntersect(everliaQr, address)).toBe(false);
    expect(rectsIntersect(everliaQr, qr)).toBe(false);
    expect(rectInside(everliaQr, thanksSafeRect())).toBe(true);
    expect(rectsIntersect(headshot, address)).toBe(false);
    expect(rectsIntersect(email, address)).toBe(true);
    expect(rectsIntersect(website, address)).toBe(true);
  });
});
