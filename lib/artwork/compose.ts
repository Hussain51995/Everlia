import sharp, { type OverlayOptions } from "sharp";
import { PDFDocument } from "pdf-lib";
import type { Font } from "opentype.js";
import type {
  BackChromeColors,
  DesignConfig,
  DesignField,
  GreetingCardFieldValues,
} from "@/lib/types/cards";
import {
  applySlugBackFieldColors,
  applySlugFrontFieldColors,
  getTemplateMeta,
  resolveBackChrome,
} from "@/lib/cards/template-meta";
import { generateQrPngBuffer } from "@/lib/artwork/qr";
import {
  CONTACT_SEPARATOR_LAYOUT,
  HEADSHOT_LAYOUT,
  ORG_LOGO_LAYOUT,
  POWERED_BY_LAYOUT,
  SENDER_CONTACT_LAYOUT,
  contactSeparatorX,
  escapeXml,
  normalizeBackQrFields,
  POSTCARD_PDF_WIDTH_PT,
  POSTCARD_PDF_HEIGHT_PT,
} from "@/lib/artwork/types";
import {
  isEverliaBrandLogoUrl,
  renderPoweredByEverliaPng,
} from "@/lib/artwork/everlia-logo";
import { opentypePathToSvgD } from "@/lib/artwork/opentype-svg-path";
import { getAppUrl } from "@/lib/app-url";

type OpenTypeParse = (buffer: ArrayBuffer) => Font;

type BundledFontId = "caveat-bold" | "noto-sans-regular" | "noto-sans-bold";

const BUNDLED_FONT_FILES: Record<BundledFontId, string> = {
  "caveat-bold": "Caveat-Bold.ttf",
  "noto-sans-regular": "NotoSans-Regular.ttf",
  "noto-sans-bold": "NotoSans-Bold.ttf",
};

let parseOpenType: OpenTypeParse | null = null;
const fontCache = new Map<BundledFontId, Font>();
const fontFileCache = new Map<BundledFontId, Buffer>();
const glyphPngCache = new Map<string, Buffer>();

async function getParseOpenType(): Promise<OpenTypeParse> {
  if (parseOpenType) return parseOpenType;

  const mod = (await import("opentype.js")) as {
    parse?: OpenTypeParse;
    default?: { parse?: OpenTypeParse };
  };
  const parseFn = mod.parse ?? mod.default?.parse;
  if (!parseFn) {
    throw new Error("opentype.js parse() is unavailable");
  }
  parseOpenType = parseFn;
  return parseFn;
}

function assertTrueTypeFont(buf: Buffer, filename: string): Buffer {
  if (buf.length < 4) {
    throw new Error(`Font ${filename} is empty or truncated`);
  }
  const tag = buf.subarray(0, 4).toString("binary");
  const isTtf =
    buf[0] === 0x00 && buf[1] === 0x01 && buf[2] === 0x00 && buf[3] === 0x00;
  const isOtto = tag === "OTTO" || tag === "true" || tag === "typ1";
  if (!isTtf && !isOtto) {
    throw new Error(
      `Font ${filename} is not a valid TTF/OTF (got ${buf.subarray(0, 8).toString("hex")})`
    );
  }
  return buf;
}

async function loadFontFileBuffer(filename: string): Promise<Buffer> {
  const fs = await import("fs/promises");
  const path = await import("path");

  const candidates: string[] = [];
  if (typeof __dirname === "string") {
    candidates.push(path.join(__dirname, "assets", "fonts", filename));
    candidates.push(
      path.join(__dirname, "..", "artwork", "assets", "fonts", filename)
    );
    candidates.push(
      path.join(__dirname, "artwork", "assets", "fonts", filename)
    );
  }
  candidates.push(
    path.join(process.cwd(), "lib", "artwork", "assets", "fonts", filename),
    path.join(process.cwd(), "public", "fonts", filename),
    path.join(process.cwd(), ".next", "server", "public", "fonts", filename)
  );

  for (const fontPath of candidates) {
    try {
      const buf = await fs.readFile(fontPath);
      return assertTrueTypeFont(buf, filename);
    } catch {
    }
  }

  const response = await fetch(`${getAppUrl()}/fonts/${filename}`);
  if (!response.ok) {
    throw new Error(
      `Failed to load ${filename} (local missing, HTTP ${response.status})`
    );
  }
  return assertTrueTypeFont(
    Buffer.from(await response.arrayBuffer()),
    filename
  );
}

async function getBundledFontFile(id: BundledFontId): Promise<Buffer> {
  const cached = fontFileCache.get(id);
  if (cached) return cached;
  const fontBuf = await loadFontFileBuffer(BUNDLED_FONT_FILES[id]);
  fontFileCache.set(id, fontBuf);
  return fontBuf;
}

async function getBundledFont(id: BundledFontId): Promise<Font> {
  const cached = fontCache.get(id);
  if (cached) return cached;

  const fontBuf = await getBundledFontFile(id);
  const ab = fontBuf.buffer.slice(
    fontBuf.byteOffset,
    fontBuf.byteOffset + fontBuf.byteLength
  );

  const parse = await getParseOpenType();
  const font = parse(ab as ArrayBuffer);
  fontCache.set(id, font);
  return font;
}

function usesCursiveFont(field: DesignField): boolean {
  if (field.key === "customer_name") return true;
  const family = field.fontFamily?.toLowerCase() ?? "";
  return family.includes("caveat") || family.includes("cursive");
}

function resolveBundledFontId(field: DesignField): BundledFontId {
  if (usesCursiveFont(field)) return "caveat-bold";
  if (field.fontWeight === "bold") return "noto-sans-bold";
  return "noto-sans-regular";
}

function measureTextWidth(
  font: Font,
  text: string,
  fontSize: number,
  letterSpacing = 0
): number {
  const base = font.getAdvanceWidth(text, fontSize);
  if (!letterSpacing || text.length <= 1) return base;
  return base + letterSpacing * (text.length - 1);
}

function breakWordToWidth(
  font: Font,
  word: string,
  fontSize: number,
  maxWidth: number,
  letterSpacing = 0
): string[] {
  if (measureTextWidth(font, word, fontSize, letterSpacing) <= maxWidth) {
    return [word];
  }

  const chunks: string[] = [];
  let rest = word;
  while (rest.length > 0) {
    let lo = 1;
    let hi = rest.length;
    let best = 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const slice = rest.slice(0, mid);
      if (measureTextWidth(font, slice, fontSize, letterSpacing) <= maxWidth) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    chunks.push(rest.slice(0, best));
    rest = rest.slice(best);
  }
  return chunks;
}

function ellipsizeToWidth(
  font: Font,
  text: string,
  fontSize: number,
  maxWidth: number,
  letterSpacing = 0
): string {
  const ellipsis = "…";
  if (measureTextWidth(font, text, fontSize, letterSpacing) <= maxWidth) {
    return text;
  }
  let lo = 0;
  let hi = text.length;
  let best = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (measureTextWidth(font, candidate, fontSize, letterSpacing) <= maxWidth) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (best <= 0) return ellipsis;
  return `${text.slice(0, best).trimEnd()}${ellipsis}`;
}

function wrapTextByWidth(
  font: Font,
  text: string,
  fontSize: number,
  maxWidth: number,
  maxLines: number,
  letterSpacing = 0
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const tokens = words.flatMap((word) =>
    breakWordToWidth(font, word, fontSize, maxWidth, letterSpacing)
  );
  const lines: string[] = [];
  let current = "";
  let tokenIndex = 0;

  while (tokenIndex < tokens.length) {
    const token = tokens[tokenIndex]!;
    const next = current ? `${current} ${token}` : token;
    const width = measureTextWidth(font, next, fontSize, letterSpacing);

    if (width > maxWidth && current) {
      lines.push(current);
      current = "";
      if (lines.length >= maxLines) break;
      continue;
    }

    current = next;
    tokenIndex += 1;
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
    current = "";
    tokenIndex = tokens.length;
  }

  const truncated =
    tokenIndex < tokens.length || Boolean(current) || lines.length > maxLines;
  const clipped = lines.slice(0, maxLines);

  if (truncated && clipped.length > 0) {
    const last = clipped.length - 1;
    clipped[last] = ellipsizeToWidth(
      font,
      clipped[last]!,
      fontSize,
      maxWidth,
      letterSpacing
    );
  }

  return clipped;
}

function wrapUnbroken(
  font: Font,
  text: string,
  fontSize: number,
  maxWidth: number,
  maxLines: number,
  letterSpacing = 0
): { lines: string[]; truncated: boolean } {
  let rest = text.trim();
  const lines: string[] = [];

  while (rest.length > 0 && lines.length < maxLines) {
    if (measureTextWidth(font, rest, fontSize, letterSpacing) <= maxWidth) {
      lines.push(rest);
      rest = "";
      break;
    }

    let lo = 1;
    let hi = rest.length;
    let best = 1;
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (
        measureTextWidth(font, rest.slice(0, mid), fontSize, letterSpacing) <=
        maxWidth
      ) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    let cut = best;
    if (lines.length < maxLines - 1) {
      const window = rest.slice(0, best);
      const breaks = ["@", "/", ".", "-"]
        .map((mark) => window.lastIndexOf(mark))
        .filter((index) => index > 0);
      const preferred = breaks.length > 0 ? Math.max(...breaks) : -1;
      if (preferred > 0) {
        cut = window[preferred] === "@" ? preferred : preferred + 1;
      }
    }

    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }

  const truncated = rest.length > 0;
  if (truncated && lines.length > 0) {
    const last = lines.length - 1;
    lines[last] = ellipsizeToWidth(
      font,
      lines[last]!,
      fontSize,
      maxWidth,
      letterSpacing
    );
  }

  return { lines, truncated };
}

export type MeasuredCardText = {
  lines: string[];
  width: number;
  lineHeight: number;
  height: number;
  truncated: boolean;
};

export async function measureCardText(options: {
  text: string;
  fontSize: number;
  maxWidth: number;
  maxLines: number;
  bold?: boolean;
  lineHeight?: number;
  unbroken?: boolean;
}): Promise<MeasuredCardText> {
  const font = await getBundledFont(
    options.bold ? "noto-sans-bold" : "noto-sans-regular"
  );
  const lineHeight = options.fontSize * (options.lineHeight ?? 1.25);
  const reported = options.unbroken
    ? wrapUnbroken(
        font,
        options.text,
        options.fontSize,
        options.maxWidth,
        options.maxLines
      )
    : (() => {
        const lines = wrapTextByWidth(
          font,
          options.text,
          options.fontSize,
          options.maxWidth,
          options.maxLines
        );
        const source = options.text.trim().replace(/\s+/g, " ");
        const reconstructed = lines
          .join(" ")
          .replace(/…/g, "")
          .replace(/\s+/g, " ")
          .trim();
        return {
          lines,
          truncated: lines.some((line) => line.includes("…")) || reconstructed !== source,
        };
      })();

  const width =
    reported.lines.reduce((max, line) => {
      return Math.max(max, measureTextWidth(font, line, options.fontSize));
    }, 0) || 0;

  return {
    lines: reported.lines,
    width: Math.ceil(width),
    lineHeight,
    height: Math.ceil(reported.lines.length * lineHeight),
    truncated: reported.truncated,
  };
}

async function fetchBuffer(url: string): Promise<Buffer> {
  const fs = await import("fs/promises");
  const path = await import("path");

  if (url.startsWith("/") && !url.startsWith("//")) {
    const localPath = path.join(process.cwd(), "public", url.replace(/^\//, ""));
    try {
      return await fs.readFile(localPath);
    } catch {
      const absolute = `${getAppUrl()}${url}`;
      const response = await fetch(absolute);
      if (!response.ok) {
        throw new Error(`Failed to load asset: ${url}`);
      }
      return Buffer.from(await response.arrayBuffer());
    }
  }

  if (url.startsWith("http://") || url.startsWith("https://")) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to load asset: ${url}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  const filePath = url.startsWith("public/")
    ? path.join(process.cwd(), url)
    : path.join(process.cwd(), "public", url.replace(/^\//, ""));
  return fs.readFile(filePath);
}

type PreparedTextLayout = {
  font: Font;
  fontId: BundledFontId;
  fontSize: number;
  color: string;
  letterSpacing: number;
  lines: Array<{ text: string; x: number; baselineY: number }>;
  needsShadow: boolean;
  shadowColor: string;
};

function shadowFillFromHex(hex: string, alpha = 0.55): string {
  const raw = hex.trim().replace(/^#/, "");
  const normalized =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => `${c}${c}`)
          .join("")
      : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return `rgba(10,8,12,${alpha})`;
  }
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

function prepareTextLayout(
  width: number,
  field: DesignField,
  value: string,
  font: Font,
  fontId: BundledFontId,
  shadowColorHex?: string
): PreparedTextLayout {
  const fontSize = field.fontSize ?? 36;
  const color = field.color ?? "#0B1F3D";
  const align = field.align ?? "left";
  const maxLines = field.maxLines ?? 3;
  const lineHeightMultiplier = field.lineHeight ?? 1.25;
  const boxWidth = field.width ?? width - field.x;
  const lineHeight = fontSize * lineHeightMultiplier;
  const letterSpacing = field.letterSpacing ?? 0;

  const displayValue =
    field.textTransform === "uppercase" ? value.toUpperCase() : value;
  const wrapped =
    field.textWrap === "unbroken"
      ? wrapUnbroken(
          font,
          displayValue,
          fontSize,
          boxWidth,
          maxLines,
          letterSpacing
        ).lines
      : wrapTextByWidth(
          font,
          displayValue,
          fontSize,
          boxWidth,
          maxLines,
          letterSpacing
        );

  const lines = wrapped.map((text, index) => {
    const lineWidth = measureTextWidth(font, text, fontSize, letterSpacing);
    let x = field.x;
    if (align === "center") x = field.x + (boxWidth - lineWidth) / 2;
    else if (align === "right") x = field.x + boxWidth - lineWidth;
    return {
      text,
      x,
      baselineY: field.y + fontSize + index * lineHeight,
    };
  });

  return {
    font,
    fontId,
    fontSize,
    color,
    letterSpacing,
    lines,
    needsShadow: isLightFillColor(color),
    shadowColor: shadowFillFromHex(shadowColorHex ?? "#0A080C", 0.55),
  };
}

async function renderTextWithGlyphPaths(
  width: number,
  height: number,
  layout: PreparedTextLayout
): Promise<Buffer> {
  const pathNodes: string[] = [];

  for (const line of layout.lines) {
    let cursor = line.x;
    for (const char of line.text) {
      // Origin path + translate avoids opentype toPathData NaN at absolute offsets.
      const d = opentypePathToSvgD(
        layout.font.getPath(char, 0, 0, layout.fontSize)
      );
      if (d) {
        const transform = `translate(${cursor} ${line.baselineY})`;
        if (layout.needsShadow) {
          pathNodes.push(
            `<path d="${d}" fill="${layout.shadowColor}" transform="translate(${cursor} ${line.baselineY + 2})"/>`
          );
        }
        pathNodes.push(
          `<path d="${d}" fill="${layout.color}" transform="${transform}"/>`
        );
      }
      cursor +=
        layout.font.getAdvanceWidth(char, layout.fontSize) +
        layout.letterSpacing;
    }
  }

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
  ${pathNodes.join("\n  ")}
</svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function rasterizeGlyphPng(
  font: Font,
  fontId: BundledFontId,
  char: string,
  fontSize: number,
  color: string
): Promise<{ png: Buffer; x1: number; y1: number; advance: number } | null> {
  const advance = font.getAdvanceWidth(char, fontSize);
  if (char === " ") {
    return { png: Buffer.alloc(0), x1: 0, y1: 0, advance };
  }

  const path = font.getPath(char, 0, 0, fontSize);
  const bb = path.getBoundingBox();
  const pad = 3;
  const gw = Math.max(1, Math.ceil(bb.x2 - bb.x1) + pad * 2);
  const gh = Math.max(1, Math.ceil(bb.y2 - bb.y1) + pad * 2);
  if (!Number.isFinite(gw) || !Number.isFinite(gh) || gw > 2000 || gh > 2000) {
    return null;
  }

  const cacheKey = `${fontId}|${fontSize}|${color}|${char}`;
  let png = glyphPngCache.get(cacheKey);
  if (!png) {
    const ox = -bb.x1 + pad;
    const oy = -bb.y1 + pad;
    // Never call toPathData at a non-origin offset — that is the NaN path bug.
    const d = opentypePathToSvgD(path);
    if (!d) {
      return { png: Buffer.alloc(0), x1: 0, y1: 0, advance };
    }
    const gsvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${gw}" height="${gh}"><path d="${d}" fill="${color}" transform="translate(${ox} ${oy})"/></svg>`
    );
    png = await sharp(gsvg).png().toBuffer();
    glyphPngCache.set(cacheKey, png);
  }

  return { png, x1: bb.x1 - pad, y1: bb.y1 - pad, advance };
}

async function renderTextWithGlyphPngs(
  width: number,
  height: number,
  layout: PreparedTextLayout
): Promise<Buffer> {
  const composites: OverlayOptions[] = [];

  for (const line of layout.lines) {
    let cursor = line.x;
    for (const char of line.text) {
      if (layout.needsShadow && char !== " ") {
        const shadow = await rasterizeGlyphPng(
          layout.font,
          layout.fontId,
          char,
          layout.fontSize,
          layout.shadowColor
        );
        if (shadow?.png.length) {
          composites.push({
            input: shadow.png,
            left: Math.round(cursor + shadow.x1),
            top: Math.round(line.baselineY + shadow.y1 + 2),
          });
        }
      }

      const glyph = await rasterizeGlyphPng(
        layout.font,
        layout.fontId,
        char,
        layout.fontSize,
        layout.color
      );
      if (!glyph) {
        cursor += layout.font.getAdvanceWidth(char, layout.fontSize);
        continue;
      }
      if (glyph.png.length) {
        composites.push({
          input: glyph.png,
          left: Math.round(cursor + glyph.x1),
          top: Math.round(line.baselineY + glyph.y1),
        });
      }
      cursor += glyph.advance + layout.letterSpacing;
    }
  }

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(composites)
    .png()
    .toBuffer();
}

async function textSvgOverlay(
  width: number,
  height: number,
  field: DesignField,
  value: string,
  shadowColorHex?: string
): Promise<Buffer> {
  const fontId = resolveBundledFontId(field);
  const font = await getBundledFont(fontId);
  const layout = prepareTextLayout(
    width,
    field,
    value,
    font,
    fontId,
    shadowColorHex
  );
  if (layout.lines.length === 0) {
    return sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
  }

  if (fontId === "caveat-bold") {
    return renderTextWithGlyphPaths(width, height, layout);
  }
  return renderTextWithGlyphPngs(width, height, layout);
}

function isLightFillColor(color: string): boolean {
  const hex = color.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.72;
}

async function circularClip(imgBuf: Buffer, size: number): Promise<Buffer> {
  const r = Math.floor(size / 2);
  const mask = Buffer.from(
    `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${r}" cy="${r}" r="${r}" fill="white"/>
    </svg>`
  );

  const resized = await sharp(imgBuf)
    .resize(size, size, { fit: "cover", position: "centre" })
    .png()
    .toBuffer();

  return sharp(resized)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

async function circularHeadshotWithBorder(
  imgBuf: Buffer,
  outerSize: number,
  photoSize: number,
  borderColor = "#FFFFFF"
): Promise<Buffer> {
  const photo = await circularClip(imgBuf, photoSize);
  const inset = Math.round((outerSize - photoSize) / 2);
  const fill = escapeXml(borderColor);
  const ring = Buffer.from(
    `<svg width="${outerSize}" height="${outerSize}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${outerSize / 2}" cy="${outerSize / 2}" r="${outerSize / 2}" fill="${fill}"/>
    </svg>`
  );

  return sharp(ring)
    .composite([{ input: photo, top: inset, left: inset }])
    .png()
    .toBuffer();
}

async function contactSeparatorOverlay(
  height: number,
  color: string,
  fullOpacity = false
): Promise<Buffer> {
  const w = CONTACT_SEPARATOR_LAYOUT.width;
  const fill = escapeXml(color);
  const opacity = fullOpacity ? 1 : 0.45;
  return sharp(
    Buffer.from(
      `<svg width="${w}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="${w}" height="${height}" fill="${fill}" opacity="${opacity}"/>
      </svg>`
    )
  )
    .png()
    .toBuffer();
}

type ContactIconKind = "phone" | "email" | "website";

async function contactIconBadge(
  kind: ContactIconKind,
  size: number,
  backgroundColor: string,
  foregroundColor = "#FFFFFF"
): Promise<Buffer> {
  const fill = escapeXml(backgroundColor);
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;
  const iconStroke = escapeXml(foregroundColor);
  const sw = Math.max(1.5, size * 0.06);

  let glyph = "";
  if (kind === "phone") {
    glyph = `<g fill="none" stroke="${iconStroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M${cx - size * 0.18} ${cy + size * 0.06}
        c${size * 0.02}-${size * 0.22} ${size * 0.14}-${size * 0.32} ${size * 0.32}-${size * 0.3}
        l${size * 0.02} ${size * 0.12}
        c-${size * 0.08} 0-${size * 0.14} ${size * 0.06}-${size * 0.14} ${size * 0.14}
        l${size * 0.1} ${size * 0.1}
        c${size * 0.1}-${size * 0.06} ${size * 0.2}-${size * 0.04} ${size * 0.28} ${size * 0.04}
        l-${size * 0.02} ${size * 0.12}
        c-${size * 0.16} ${size * 0.06}-${size * 0.34} 0-${size * 0.46}-${size * 0.12}
        -${size * 0.12}-${size * 0.12}-${size * 0.18}-${size * 0.3}-${size * 0.1}-${size * 0.46}z"/>
    </g>`;
  } else if (kind === "email") {
    glyph = `<g fill="none" stroke="${iconStroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
      <rect x="${cx - size * 0.22}" y="${cy - size * 0.16}" width="${size * 0.44}" height="${size * 0.32}" rx="${size * 0.04}"/>
      <path d="M${cx - size * 0.22} ${cy - size * 0.1} L${cx} ${cy + size * 0.04} L${cx + size * 0.22} ${cy - size * 0.1}"/>
    </g>`;
  } else {
    glyph = `<g fill="none" stroke="${iconStroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="${cx}" cy="${cy}" r="${size * 0.22}"/>
      <path d="M${cx - size * 0.22} ${cy} H${cx + size * 0.22}"/>
      <path d="M${cx} ${cy - size * 0.22} C${cx - size * 0.1} ${cy - size * 0.08} ${cx - size * 0.1} ${cy + size * 0.08} ${cx} ${cy + size * 0.22}
        C${cx + size * 0.1} ${cy + size * 0.08} ${cx + size * 0.1} ${cy - size * 0.08} ${cx} ${cy - size * 0.22}Z"/>
    </g>`;
  }

  const svg = `<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>
    ${glyph}
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

export type ComposeLayoutOptions = {
  contactIconLeftOfField?: boolean;
  contactIconSize?: number;
  contactIconCenterOnTextBlock?: boolean;
  drawOrganizationLineAsText?: boolean;
  drawSenderNameAsText?: boolean;
  preserveFieldPositions?: boolean;
  poweredBy?: { x: number; y: number; width: number; height: number } | null;
};

async function composeSide(options: {
  backgroundUrl: string;
  fields: DesignField[];
  values: GreetingCardFieldValues;
  qrToken: string;
  width: number;
  height: number;
  backChrome?: BackChromeColors;
  textShadowColor?: string;
  layout?: ComposeLayoutOptions;
}): Promise<Buffer> {
  const {
    backgroundUrl,
    fields,
    values,
    qrToken,
    width,
    height,
    backChrome,
    textShadowColor,
    layout,
  } = options;
  const background = await fetchBuffer(backgroundUrl);
  const contactTextColor =
    fields.find((f) => f.key === "phone")?.color ??
    fields.find((f) => f.key === "email_address")?.color ??
    fields.find((f) => f.key === "sender_name")?.color ??
    "#557393";
  const iconBackground =
    backChrome?.iconBackground ?? contactTextColor;
  const iconForeground = backChrome?.iconForeground ?? "#FFFFFF";
  const dividerColor = backChrome?.divider ?? contactTextColor;
  const qrDark = backChrome?.qrDark ?? contactTextColor;
  const qrLight = backChrome?.qrLight ?? "#00000000";
  const poweredByColor = backChrome?.poweredBy ?? contactTextColor;
  const footerBackground = backChrome?.footerBackground;
  const headshotBorder = backChrome?.headshotBorder ?? "#FFFFFF";

  const composites: OverlayOptions[] = [];

  const hasHeadshot = Boolean(values.profile_image?.trim());

  for (const field of fields) {
    if (field.type === "text") {
      if (field.key === "organization_line" && !layout?.drawOrganizationLineAsText) {
        continue;
      }
      if (field.key === "sender_name" && !layout?.drawSenderNameAsText) {
        continue;
      }
      const value = values[field.key]?.trim();
      if (!value) continue;

      const isDetail =
        field.key === "phone" ||
        field.key === "email_address" ||
        field.key === "website";

      let textField = field;
      if (!hasHeadshot && isDetail && !layout?.preserveFieldPositions) {
        textField = {
          ...field,
          x: SENDER_CONTACT_LAYOUT.x,
          width: SENDER_CONTACT_LAYOUT.textWidth,
        };
      }

      if (isDetail && (hasHeadshot || layout?.contactIconLeftOfField)) {
        const kind: ContactIconKind =
          field.key === "phone"
            ? "phone"
            : field.key === "email_address"
              ? "email"
              : "website";
        const iconSize = layout?.contactIconSize ?? SENDER_CONTACT_LAYOUT.iconSize;
        const iconGap = SENDER_CONTACT_LAYOUT.iconGap;
        const iconLeft = layout?.contactIconLeftOfField
          ? Math.round(textField.x - iconSize - iconGap)
          : Math.round(SENDER_CONTACT_LAYOUT.iconX);
        try {
          const icon = await contactIconBadge(
            kind,
            iconSize,
            iconBackground,
            iconForeground
          );
          const fontSize =
            field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize;
          let iconTop =
            field.y + Math.round((fontSize - iconSize) / 2);
          if (layout?.contactIconCenterOnTextBlock) {
            const measured = await measureCardText({
              text: value,
              fontSize,
              maxWidth: textField.width ?? width - textField.x,
              maxLines: textField.maxLines ?? 3,
              lineHeight: textField.lineHeight ?? 1.25,
              unbroken: textField.textWrap === "unbroken",
            });
            iconTop =
              field.y + Math.round((measured.height - iconSize) / 2);
          }
          composites.push({
            input: icon,
            top: Math.round(iconTop),
            left: iconLeft,
          });
        } catch {
        }
      }

      composites.push({
        input: await textSvgOverlay(
          width,
          height,
          textField,
          value,
          textShadowColor
        ),
        top: 0,
        left: 0,
      });
      continue;
    }

    if (field.type === "image") {
      const imageUrl = values[field.key];
      const w = field.width ?? 200;
      const h = field.height ?? 200;

      if (field.key === "profile_image") {
        const headshotUrl = imageUrl?.trim() ?? "";
        const senderName = values.sender_name?.trim() ?? "";
        if (!headshotUrl && !senderName) continue;

        const nameField =
          fields.find((f) => f.key === "sender_name" && f.type === "text") ??
          null;
        const fontSize =
          nameField?.fontSize ?? SENDER_CONTACT_LAYOUT.nameFontSize;
        const nameX = hasHeadshot
          ? (nameField?.x ?? SENDER_CONTACT_LAYOUT.detailsX)
          : SENDER_CONTACT_LAYOUT.x;
        const nameY =
          nameField?.y ??
          HEADSHOT_LAYOUT.y + SENDER_CONTACT_LAYOUT.nameTopInset;

        if (headshotUrl) {
          try {
            const imgBuf = await fetchBuffer(headshotUrl);
            const outer = Math.min(w, h);
            const photoSize = Math.min(
              HEADSHOT_LAYOUT.photoSize,
              outer - HEADSHOT_LAYOUT.borderWidth * 2
            );
            const bordered = await circularHeadshotWithBorder(
              imgBuf,
              outer,
              photoSize,
              headshotBorder
            );
            composites.push({
              input: bordered,
              top: Math.round(field.y + (h - outer) / 2),
              left: Math.round(field.x + (w - outer) / 2),
            });

            const sepH =
              outer -
              CONTACT_SEPARATOR_LAYOUT.topInset -
              CONTACT_SEPARATOR_LAYOUT.bottomInset;
            const sep = await contactSeparatorOverlay(
              Math.max(1, sepH),
              dividerColor,
              Boolean(backChrome?.divider)
            );
            composites.push({
              input: sep,
              top: Math.round(
                field.y + CONTACT_SEPARATOR_LAYOUT.topInset
              ),
              left: Math.round(contactSeparatorX()),
            });
          } catch {
          }
        }

        if (senderName && !layout?.drawSenderNameAsText) {
          const textField: DesignField = {
            key: "sender_name",
            type: "text",
            x: nameX,
            y: nameY,
            width: nameField?.width ?? SENDER_CONTACT_LAYOUT.textWidth,
            fontSize,
            color: nameField?.color,
            align: "left",
            fontWeight: nameField?.fontWeight ?? "bold",
            maxLines: nameField?.maxLines ?? SENDER_CONTACT_LAYOUT.nameMaxLines,
            lineHeight: nameField?.lineHeight ?? 1.2,
          };
          composites.push({
            input: await textSvgOverlay(
              width,
              height,
              textField,
              senderName,
              textShadowColor
            ),
            top: 0,
            left: 0,
          });
        }
        continue;
      }

      if (field.key === "company_logo") {
        const logoUrl = imageUrl?.trim() ?? "";
        const orgLine = values.organization_line?.trim() ?? "";
        const hasLogo = Boolean(logoUrl && !isEverliaBrandLogoUrl(logoUrl));
        if (!hasLogo && layout?.drawOrganizationLineAsText) continue;
        if (!hasLogo && !orgLine) continue;

        let textX = field.x;
        if (hasLogo) {
          try {
            const imgBuf = await fetchBuffer(logoUrl);
            const finalBuf = await sharp(imgBuf)
              .resize(w, h, {
                fit: "contain",
                background: { r: 0, g: 0, b: 0, alpha: 0 },
              })
              .png()
              .toBuffer();
            composites.push({
              input: finalBuf,
              top: Math.round(field.y),
              left: Math.round(field.x),
            });
            textX = field.x + w + ORG_LOGO_LAYOUT.gap;
          } catch {
          }
        }

        if (orgLine && !layout?.drawOrganizationLineAsText) {
          const lineField =
            fields.find(
              (f) => f.key === "organization_line" && f.type === "text"
            ) ?? null;
          const fontSize = lineField?.fontSize ?? 28;
          const orgColor =
            lineField?.color ??
            fields.find((f) => f.key === "sender_name" && f.type === "text")
              ?.color ??
            fields.find((f) => f.key === "phone" && f.type === "text")?.color;
          const textField: DesignField = {
            key: "organization_line",
            type: "text",
            x: textX,
            y:
              field.y +
              Math.round((h - fontSize) / 2),
            width: lineField?.width ?? 700,
            fontSize,
            color: orgColor,
            align: "left",
            fontWeight: lineField?.fontWeight ?? "bold",
            maxLines: 1,
          };
          composites.push({
            input: await textSvgOverlay(
              width,
              height,
              textField,
              orgLine,
              textShadowColor
            ),
            top: 0,
            left: 0,
          });
        }
        continue;
      }

      if (!imageUrl) continue;
      const imgBuf = await fetchBuffer(imageUrl);

      let finalBuf: Buffer;
      if (field.shape === "circle") {
        const diameter = Math.min(w, h);
        finalBuf = await circularClip(imgBuf, diameter);
        const offsetX = Math.round(field.x + (w - diameter) / 2);
        const offsetY = Math.round(field.y + (h - diameter) / 2);
        composites.push({
          input: finalBuf,
          top: offsetY,
          left: offsetX,
        });
      } else {
        finalBuf = await sharp(imgBuf)
          .resize(w, h, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
          .png()
          .toBuffer();
        composites.push({
          input: finalBuf,
          top: Math.round(field.y),
          left: Math.round(field.x),
        });
      }
      continue;
    }

    if (field.type === "qr") {
      const size = field.size ?? field.width ?? 280;
      const respondUrl = `${getAppUrl()}/respond/${qrToken}`;
      const qrBuf = await generateQrPngBuffer(
        respondUrl,
        size,
        qrDark,
        qrLight
      );
      composites.push({
        input: qrBuf,
        top: Math.round(field.y),
        left: Math.round(field.x),
      });
    }
  }

  const isBackSide = fields.some((f) => f.type === "qr" || f.key === "qr_code");
  if (isBackSide && layout?.poweredBy !== null) {
    const left = Math.round(layout?.poweredBy?.x ?? POWERED_BY_LAYOUT.x);
    const top = Math.round(layout?.poweredBy?.y ?? POWERED_BY_LAYOUT.y);
    const stripW = layout?.poweredBy?.width ?? POWERED_BY_LAYOUT.width;
    const stripH = layout?.poweredBy?.height ?? POWERED_BY_LAYOUT.height;

    let backdropPlate: Buffer | undefined;
    try {
      backdropPlate = await sharp(background)
        .resize(width, height, { fit: "cover" })
        .extract({ left, top, width: stripW, height: stripH })
        .png()
        .toBuffer();
    } catch {
    }

    const poweredBy = await renderPoweredByEverliaPng(
      stripW,
      stripH,
      poweredByColor,
      { backdropPlate, footerBackground }
    );
    composites.push({
      input: poweredBy,
      top,
      left,
    });
  }

  return sharp(background)
    .resize(width, height, { fit: "cover" })
    .composite(composites)
    .png()
    .toBuffer();
}

export async function composePostcardArtwork(options: {
  designConfig: DesignConfig;
  frontBackgroundUrl: string;
  backBackgroundUrl: string;
  fieldValues: GreetingCardFieldValues;
  qrToken: string;
  templateSlug?: string;
  backFields?: DesignField[];
  layout?: ComposeLayoutOptions;
}): Promise<{ frontPng: Buffer; backPng: Buffer }> {
  const {
    designConfig,
    frontBackgroundUrl,
    backBackgroundUrl,
    fieldValues,
    qrToken,
    templateSlug,
  } = options;

  const width = designConfig.width;
  const height = designConfig.height;

  const backChrome = resolveBackChrome(designConfig, templateSlug);
  const slugMeta = templateSlug ? getTemplateMeta(templateSlug) : undefined;
  const textShadowColor = slugMeta?.textShadowColor;
  const frontFields = applySlugFrontFieldColors(
    designConfig.front.fields,
    templateSlug
  );
  const coloredBack = applySlugBackFieldColors(
    designConfig.back.fields,
    templateSlug
  );
  const backFields = options.backFields
    ? options.backFields
    : options.layout?.preserveFieldPositions
      ? coloredBack
      : normalizeBackQrFields(coloredBack);

  const [frontPng, backPng] = await Promise.all([
    composeSide({
      backgroundUrl: frontBackgroundUrl,
      fields: frontFields,
      values: fieldValues,
      qrToken,
      width,
      height,
      textShadowColor,
    }),
    composeSide({
      backgroundUrl: backBackgroundUrl,
      fields: backFields,
      values: fieldValues,
      qrToken,
      width,
      height,
      backChrome,
      textShadowColor,
      layout: options.layout,
    }),
  ]);

  return { frontPng, backPng };
}

export async function postcardPngsToPdf(
  frontPng: Buffer,
  backPng: Buffer,
  widthPt = POSTCARD_PDF_WIDTH_PT,
  heightPt = POSTCARD_PDF_HEIGHT_PT
): Promise<Buffer> {
  const pdf = await PDFDocument.create();

  for (const png of [frontPng, backPng]) {
    const image = await pdf.embedPng(png);
    const page = pdf.addPage([widthPt, heightPt]);
    page.drawImage(image, {
      x: 0,
      y: 0,
      width: widthPt,
      height: heightPt,
    });
  }

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
