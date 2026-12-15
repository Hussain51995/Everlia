import sharp from "sharp";
import {
  BACK_QR_LAYOUT,
  HEADSHOT_LAYOUT,
  ORG_BRAND_LINE_LAYOUT,
  ORG_LOGO_LAYOUT,
  POWERED_BY_LAYOUT,
  SENDER_CONTACT_LAYOUT,
  contactStackYs,
} from "@/lib/artwork/types";

export const THANKS_POSTCARD_4X6 = {
  widthPx: 1875,
  heightPx: 1275,
  widthIn: 6.25,
  heightIn: 4.25,
  bleedPx: 37,
  safeInsetPx: 60,
  addressBlock: {
    widthPx: 1067,
    heightPx: 780,
    anchor: "bottom-right",
  },
  providerQrArea: {
    widthPx: 440,
    heightPx: 455,
    anchor: "top-right",
  },
  handwritingReserve: {
    leftPx: 60,
    topPx: 60,
    widthPx: 720,
    heightPx: 400,
    sampleMessage: "Warmly, Jordan Blake.",
    sampleFontSize: "auto",
    universalBound: false,
    active: false,
  },
} as const;

export const EVERLIA_TRIM_PX = { width: 1800, height: 1200 } as const;

export type PixelRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export function thanksBleedPadding(): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const { widthPx, heightPx, bleedPx } = THANKS_POSTCARD_4X6;
  const left = bleedPx;
  const top = bleedPx;
  const right = widthPx - EVERLIA_TRIM_PX.width - left;
  const bottom = heightPx - EVERLIA_TRIM_PX.height - top;
  if (right < bleedPx || bottom < bleedPx) {
    throw new Error("Everlia trim does not fit inside the Thanks.io bleed");
  }
  return { left, top, right, bottom };
}

export function thanksAddressBlockRect(): PixelRect {
  const { widthPx, heightPx, addressBlock } = THANKS_POSTCARD_4X6;
  return {
    left: widthPx - addressBlock.widthPx,
    top: heightPx - addressBlock.heightPx,
    width: addressBlock.widthPx,
    height: addressBlock.heightPx,
  };
}

export function thanksProviderQrRect(): PixelRect {
  const { widthPx, providerQrArea } = THANKS_POSTCARD_4X6;
  return {
    left: widthPx - providerQrArea.widthPx,
    top: 0,
    width: providerQrArea.widthPx,
    height: providerQrArea.heightPx,
  };
}

export function thanksSafeRect(): PixelRect {
  const inset = THANKS_POSTCARD_4X6.safeInsetPx;
  return {
    left: inset,
    top: inset,
    width: THANKS_POSTCARD_4X6.widthPx - inset * 2,
    height: THANKS_POSTCARD_4X6.heightPx - inset * 2,
  };
}

export function mapTrimRectToThanksCanvas(
  x: number,
  y: number,
  width: number,
  height: number
): PixelRect {
  const pad = thanksBleedPadding();
  return {
    left: x + pad.left,
    top: y + pad.top,
    width,
    height,
  };
}

export function rectsIntersect(a: PixelRect, b: PixelRect): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

export function rectInside(inner: PixelRect, outer: PixelRect): boolean {
  return (
    inner.left >= outer.left &&
    inner.top >= outer.top &&
    inner.left + inner.width <= outer.left + outer.width &&
    inner.top + inner.height <= outer.top + outer.height
  );
}

export async function placeTrimWithEdgeBleed(trimPng: Buffer): Promise<Buffer> {
  const meta = await sharp(trimPng).metadata();
  if (
    meta.width !== EVERLIA_TRIM_PX.width ||
    meta.height !== EVERLIA_TRIM_PX.height
  ) {
    throw new Error(
      `Expected ${EVERLIA_TRIM_PX.width}×${EVERLIA_TRIM_PX.height} trim, got ${meta.width}×${meta.height}`
    );
  }

  const pad = thanksBleedPadding();
  return sharp(trimPng)
    .extend({
      ...pad,
      extendWith: "copy",
    })
    .png()
    .toBuffer();
}

export async function stretchTrimToThanksPage(trimPng: Buffer): Promise<Buffer> {
  return sharp(trimPng)
    .resize(THANKS_POSTCARD_4X6.widthPx, THANKS_POSTCARD_4X6.heightPx, {
      fit: "fill",
    })
    .png()
    .toBuffer();
}

export async function placeTrimOnMirroredBackground(options: {
  composedTrim: Buffer;
  backgroundTrim: Buffer;
}): Promise<Buffer> {
  const composedMeta = await sharp(options.composedTrim).metadata();
  const backgroundMeta = await sharp(options.backgroundTrim).metadata();
  if (
    composedMeta.width !== EVERLIA_TRIM_PX.width ||
    composedMeta.height !== EVERLIA_TRIM_PX.height ||
    backgroundMeta.width !== EVERLIA_TRIM_PX.width ||
    backgroundMeta.height !== EVERLIA_TRIM_PX.height
  ) {
    throw new Error("Bleed placement expects 1800×1200 trim and background");
  }

  const pad = thanksBleedPadding();
  const extendedBackground = await sharp(options.backgroundTrim)
    .extend({ ...pad, extendWith: "mirror" })
    .png()
    .toBuffer();

  return sharp(extendedBackground)
    .composite([
      {
        input: options.composedTrim,
        left: pad.left,
        top: pad.top,
      },
    ])
    .png()
    .toBuffer();
}

export async function extractPlacedTrim(canvasPng: Buffer): Promise<Buffer> {
  const pad = thanksBleedPadding();
  return sharp(canvasPng)
    .extract({
      left: pad.left,
      top: pad.top,
      width: EVERLIA_TRIM_PX.width,
      height: EVERLIA_TRIM_PX.height,
    })
    .png()
    .toBuffer();
}

export async function replaceRectWithPlate(
  artPng: Buffer,
  platePng: Buffer,
  rect: PixelRect
): Promise<Buffer> {
  const patch = await sharp(platePng)
    .extract({
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    })
    .png()
    .toBuffer();

  return sharp(artPng)
    .composite([{ input: patch, left: rect.left, top: rect.top }])
    .png()
    .toBuffer();
}

export type BackElementPlan = {
  id: string;
  action: "kept" | "constrained" | "covered";
  reason: string;
};

export function planApproachAPlusBack(): {
  elements: BackElementPlan[];
  freeBand: PixelRect;
  handwritingPlacement: "unknown";
} {
  const address = thanksAddressBlockRect();
  const safe = thanksSafeRect();
  const pad = thanksBleedPadding();
  const contactY = contactStackYs();
  const headshot = mapTrimRectToThanksCanvas(
    HEADSHOT_LAYOUT.x,
    HEADSHOT_LAYOUT.y,
    HEADSHOT_LAYOUT.width,
    HEADSHOT_LAYOUT.height
  );
  const qr = mapTrimRectToThanksCanvas(
    BACK_QR_LAYOUT.qrX,
    BACK_QR_LAYOUT.qrY,
    BACK_QR_LAYOUT.size,
    BACK_QR_LAYOUT.size
  );

  const logo = mapTrimRectToThanksCanvas(
    ORG_LOGO_LAYOUT.x,
    ORG_LOGO_LAYOUT.y,
    ORG_LOGO_LAYOUT.width,
    ORG_LOGO_LAYOUT.height
  );
  const orgMaxWidth = address.left - 8 - (ORG_BRAND_LINE_LAYOUT.x + pad.left);

  const name = mapTrimRectToThanksCanvas(
    SENDER_CONTACT_LAYOUT.detailsX,
    contactY.sender_name,
    SENDER_CONTACT_LAYOUT.textWidth,
    Math.ceil(SENDER_CONTACT_LAYOUT.nameFontSize * 1.2 * 2)
  );
  const phone = mapTrimRectToThanksCanvas(
    SENDER_CONTACT_LAYOUT.detailsX,
    contactY.phone,
    SENDER_CONTACT_LAYOUT.textWidth,
    SENDER_CONTACT_LAYOUT.detailFontSize + 8
  );

  const elements: BackElementPlan[] = [
    {
      id: "organization_logo",
      action:
        rectsIntersect(logo, address) || !rectInside(logo, safe)
          ? "covered"
          : "kept",
      reason: "Logo box is inside the safe zone and outside the address block",
    },
    {
      id: "organization_name",
      action: orgMaxWidth < ORG_BRAND_LINE_LAYOUT.width ? "constrained" : "kept",
      reason: `Field width limited to ${orgMaxWidth}px so the line ends before the address block`,
    },
    {
      id: "agent_headshot",
      action: rectsIntersect(headshot, address) ? "covered" : "kept",
      reason: "Headshot box does not enter the address block",
    },
    {
      id: "agent_name",
      action: rectsIntersect(name, address) ? "covered" : "kept",
      reason: "Two-line name box stays above the address block",
    },
    {
      id: "agent_phone",
      action: rectsIntersect(phone, address) ? "covered" : "kept",
      reason: "Phone line stays above the address block",
    },
    {
      id: "everlia_qr",
      action:
        rectsIntersect(qr, address) || !rectInside(qr, safe) ? "covered" : "kept",
      reason: "Existing QR stays at the bottom left, inside the safe zone",
    },
    {
      id: "agent_email",
      action: "covered",
      reason:
        "Contact column meets the address block. The composer pins the icon to that column, so the line cannot move into the open band without a composition change",
    },
    {
      id: "agent_website",
      action: "covered",
      reason:
        "Website line sits in the address block. Same icon-column limit as email",
    },
    {
      id: "powered_by",
      action: "covered",
      reason:
        "Powered by Everlia is drawn at a fixed position that intersects the address block. Its coordinates are not a template field",
    },
  ];

  const freeTop = headshot.top + headshot.height + 12;
  const freeBottom = qr.top - 12;
  const freeBand: PixelRect = {
    left: safe.left,
    top: freeTop,
    width: address.left - 12 - safe.left,
    height: Math.max(0, freeBottom - freeTop),
  };

  return {
    elements,
    freeBand,
    handwritingPlacement: "unknown",
  };
}
