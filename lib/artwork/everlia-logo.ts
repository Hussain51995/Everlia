import sharp, { type OverlayOptions } from "sharp";
import type { Font } from "opentype.js";
import { getAppUrl } from "@/lib/app-url";
import { poweredByInkColor } from "@/lib/artwork/ink-color";
import { opentypePathToSvgD } from "@/lib/artwork/opentype-svg-path";

export { poweredByInkColor } from "@/lib/artwork/ink-color";

export const EVERLIA_LOGO_PUBLIC_PATH = "/brand/everlia-logo.svg";

export function isEverliaBrandLogoUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return (
    url.includes("/brand/everlia-logo") ||
    url.endsWith("everlia-logo.svg") ||
    url === EVERLIA_LOGO_PUBLIC_PATH
  );
}

type OpenTypeParse = (buffer: ArrayBuffer) => Font;

let parseOpenType: OpenTypeParse | null = null;
let logoFont: Font | null = null;

async function getLogoFont(): Promise<Font> {
  if (logoFont) return logoFont;

  const fs = await import("fs/promises");
  const path = await import("path");
  const filename = "NotoSans-Bold.ttf";
  const candidates: string[] = [];
  if (typeof __dirname === "string") {
    candidates.push(path.join(__dirname, "assets", "fonts", filename));
  }
  candidates.push(
    path.join(process.cwd(), "lib", "artwork", "assets", "fonts", filename),
    path.join(process.cwd(), "public", "fonts", filename)
  );

  let fontBuf: Buffer | null = null;
  for (const fontPath of candidates) {
    try {
      fontBuf = await fs.readFile(fontPath);
      break;
    } catch {
    }
  }
  if (!fontBuf) {
    const response = await fetch(`${getAppUrl()}/fonts/${filename}`);
    if (!response.ok) {
      throw new Error(`Failed to load logo font ${filename}`);
    }
    fontBuf = Buffer.from(await response.arrayBuffer());
  }

  if (!parseOpenType) {
    const mod = (await import("opentype.js")) as {
      parse?: OpenTypeParse;
      default?: { parse?: OpenTypeParse };
    };
    const parseFn = mod.parse ?? mod.default?.parse;
    if (!parseFn) throw new Error("opentype.js parse() is unavailable");
    parseOpenType = parseFn;
  }

  const ab = fontBuf.buffer.slice(
    fontBuf.byteOffset,
    fontBuf.byteOffset + fontBuf.byteLength
  );
  logoFont = parseOpenType(ab as ArrayBuffer);
  return logoFont;
}

function textPaths(
  font: Font,
  text: string,
  x: number,
  y: number,
  fontSize: number,
  fill: string,
  letterSpacing = 0
): string {
  let cursor = x;
  const parts: string[] = [];
  for (const char of text) {
    const d = opentypePathToSvgD(font.getPath(char, 0, 0, fontSize), 2);
    if (d) {
      parts.push(
        `<path d="${d}" fill="${fill}" transform="translate(${cursor} ${y})"/>`
      );
    }
    cursor += font.getAdvanceWidth(char, fontSize) + letterSpacing;
  }
  return parts.join("");
}

async function loadEverliaMarkPng(size: number): Promise<Buffer> {
  const fs = await import("fs/promises");
  const path = await import("path");
  const candidates = [
    path.join(process.cwd(), "public", "brand", "everlia-logo.png"),
    path.join(process.cwd(), "public", "brand", "everlia-logo.svg"),
  ];
  let raw: Buffer | null = null;
  for (const filePath of candidates) {
    try {
      raw = await fs.readFile(filePath);
      break;
    } catch {
    }
  }
  if (!raw) {
    const response = await fetch(`${getAppUrl()}/brand/everlia-logo.png`);
    if (!response.ok) {
      throw new Error("Failed to load Everlia logo mark");
    }
    raw = Buffer.from(await response.arrayBuffer());
  }
  return sharp(raw)
    .resize(size, size, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
}

async function renderCapsuleMask(width: number, height: number): Promise<Buffer> {
  const radius = Math.round(height / 2);
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="#ffffff"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function renderPoweredByCapsuleBackdrop(
  width: number,
  height: number,
  backdropPlate?: Buffer,
  footerBackground?: string
): Promise<Buffer> {
  const mask = await renderCapsuleMask(width, height);
  const layers: OverlayOptions[] = [];
  const radius = Math.round(height / 2);

  if (footerBackground) {
    const solidSvg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="${footerBackground}"/>
</svg>`;
    layers.push({
      input: await sharp(Buffer.from(solidSvg)).png().toBuffer(),
      top: 0,
      left: 0,
    });
  } else {
    if (backdropPlate) {
      const blurred = await sharp(backdropPlate)
        .resize(width, height, { fit: "cover" })
        .blur(16)
        .modulate({ brightness: 1.12 })
        .png()
        .toBuffer();
      const frosted = await sharp(blurred)
        .composite([{ input: mask, blend: "dest-in" }])
        .png()
        .toBuffer();
      layers.push({ input: frosted, top: 0, left: 0 });
    }

    const veilSvg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="veil" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.82"/>
      <stop offset="45%" stop-color="#ffffff" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#f4f8fb" stop-opacity="0.78"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" ry="${radius}" fill="url(#veil)"/>
</svg>`;
    layers.push({
      input: await sharp(Buffer.from(veilSvg)).png().toBuffer(),
      top: 0,
      left: 0,
    });
  }

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(layers)
    .png()
    .toBuffer();
}

export async function renderPoweredByEverliaPng(
  width: number,
  height: number,
  textColor = "#557393",
  options?: { backdropPlate?: Buffer; footerBackground?: string }
): Promise<Buffer> {
  const ink = poweredByInkColor(textColor);
  const font = await getLogoFont();
  const markSize = Math.max(18, Math.round(height * 0.55));
  const mark = await loadEverliaMarkPng(markSize);

  const leftLabel = "Powered by";
  const rightLabel = "Everlia";
  const fontSize = Math.max(14, Math.round(height * 0.34));
  const gap = Math.round(fontSize * 0.35);

  const leftWidth = Math.round(font.getAdvanceWidth(leftLabel, fontSize));
  const rightWidth = Math.round(font.getAdvanceWidth(rightLabel, fontSize));
  const totalWidth = leftWidth + gap + markSize + gap + rightWidth;
  const startX = Math.max(0, Math.round((width - totalWidth) / 2));
  const sample = font.getPath("y", 0, 0, fontSize).getBoundingBox();
  const ascent = Math.max(0, -sample.y1);
  const descent = Math.max(0, sample.y2);
  const baseline = Math.min(
    height - Math.ceil(descent) - 2,
    Math.max(Math.ceil(ascent) + 2, Math.round((height + ascent - descent) / 2))
  );
  const markTop = Math.round((height - markSize) / 2);
  const markLeft = startX + leftWidth + gap;

  const leftPaths = textPaths(
    font,
    leftLabel,
    startX,
    baseline,
    fontSize,
    ink
  );
  const rightPaths = textPaths(
    font,
    rightLabel,
    markLeft + markSize + gap,
    baseline,
    fontSize,
    ink
  );

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  ${leftPaths}
  ${rightPaths}
</svg>`;

  const textLayer = await sharp(Buffer.from(svg)).png().toBuffer();
  const capsule = await renderPoweredByCapsuleBackdrop(
    width,
    height,
    options?.backdropPlate,
    options?.footerBackground
  );

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      { input: capsule, top: 0, left: 0 },
      { input: textLayer, top: 0, left: 0 },
      {
        input: mark,
        top: markTop,
        left: markLeft,
      },
    ])
    .png()
    .toBuffer();
}
