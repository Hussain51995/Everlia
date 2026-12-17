import { measureCardText, type ComposeLayoutOptions } from "@/lib/artwork/compose";
import {
  BACK_QR_LAYOUT,
  CONTACT_SEPARATOR_LAYOUT,
  HEADSHOT_LAYOUT,
  ORG_BRAND_LINE_LAYOUT,
  ORG_LOGO_LAYOUT,
  POWERED_BY_LAYOUT,
  SENDER_CONTACT_LAYOUT,
  contactSeparatorX,
} from "@/lib/artwork/types";
import type { DesignField } from "@/lib/types/cards";
import {
  mapTrimRectToThanksCanvas,
  rectsIntersect,
  thanksAddressBlockRect,
  thanksBleedPadding,
  thanksProviderQrRect,
  thanksSafeRect,
  type PixelRect,
} from "@/lib/mail/thanksio-artwork";

export class ThanksIoArtworkError extends Error {
  readonly code = "THANKS_IO_ARTWORK_INVALID";

  constructor(message: string) {
    super(message);
    this.name = "ThanksIoArtworkError";
  }
}

export type ThanksIoBackContent = {
  organizationName: string;
  agentName: string;
  phone?: string;
  email?: string;
  website?: string;
  hasLogo: boolean;
  hasHeadshot: boolean;
  colors: {
    organization: string;
    agent: string;
    detail: string;
  };
};

export type ThanksIoBackLayout = {
  fields: DesignField[];
  composeLayout: ComposeLayoutOptions;
  boxes: Record<string, PixelRect>;
  limitations: string[];
  included: string[];
  approach: "A+";
  handwritingReserve: null;
};

type FittedText = {
  fontSize: number;
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
};

const CONTACT_STACK_GAP = 16;
const ICON = SENDER_CONTACT_LAYOUT.iconSize;
const ICON_GAP = SENDER_CONTACT_LAYOUT.iconGap;
const TEXT_WIDTH_PAD = 6;
const NAME_SEP_PAD = 45;
const NAME_MAX_LINES = 2;
const CONTACT_MAX_LINES = 2;
const NAME_PREFERRED_FONT = 72;
const NAME_MIN_FONT = 28;
const CONTACT_MAX_FONT = SENDER_CONTACT_LAYOUT.detailFontSize;
const CONTACT_MIN_FONT = 16;

function trimRightLimitForBand(top: number, bottom: number): number {
  const pad = thanksBleedPadding();
  const safe = thanksSafeRect();
  const address = thanksAddressBlockRect();
  const providerQr = thanksProviderQrRect();
  const canvasTop = top + pad.top;
  const canvasBottom = bottom + pad.top;
  let right = safe.left + safe.width - pad.left - 8;

  if (canvasBottom > address.top && canvasTop < address.top + address.height) {
    right = Math.min(right, address.left - pad.left - 12);
  }
  if (
    canvasBottom > providerQr.top &&
    canvasTop < providerQr.top + providerQr.height
  ) {
    right = Math.min(right, providerQr.left - pad.left - 12);
  }
  return right;
}

function clean(value: string | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

async function fitInBox(options: {
  text: string;
  maxWidth: number;
  maxHeight: number;
  maxLines: number;
  maxFont: number;
  minFont: number;
  bold?: boolean;
  lineHeight?: number;
  unbroken?: boolean;
}): Promise<FittedText | null> {
  const lineHeightRatio = options.lineHeight ?? 1.25;
  for (let fontSize = options.maxFont; fontSize >= options.minFont; fontSize -= 2) {
    const measured = await measureCardText({
      text: options.text,
      fontSize,
      maxWidth: options.maxWidth,
      maxLines: options.maxLines,
      bold: options.bold,
      lineHeight: lineHeightRatio,
      unbroken: options.unbroken,
    });
    if (!measured.truncated && measured.height <= options.maxHeight && measured.lines.length > 0) {
      return {
        fontSize,
        lines: measured.lines,
        width: Math.max(measured.width, 1),
        height: measured.height,
        lineHeight: measured.lineHeight,
      };
    }
  }
  return null;
}

function trimBox(x: number, y: number, width: number, height: number): PixelRect {
  return mapTrimRectToThanksCanvas(x, y, Math.ceil(width), Math.ceil(height));
}

export function thanksIoSignOff(senderFullName: string): string {
  const name = clean(senderFullName);
  if (!name) {
    throw new ThanksIoArtworkError(
      "The card sender name is required for the Thanks.io message"
    );
  }
  return `Warmly, ${name}.`;
}

export function assertThanksIoQrDestination(
  token: string,
  respondUrl: string,
  productionArtwork: boolean
): void {
  if (!productionArtwork) return;
  let hostname = "";
  try {
    hostname = new URL(respondUrl).hostname.toLowerCase();
  } catch {
    hostname = "";
  }
  const local =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".local");
  if (local || token === "preview-dummy-token" || respondUrl.includes("preview-dummy-token")) {
    throw new ThanksIoArtworkError(
      "Production Thanks.io artwork cannot use a localhost URL or a preview token"
    );
  }
}

export async function planThanksIoBackLayout(
  content: ThanksIoBackContent
): Promise<ThanksIoBackLayout> {
  const agentName = clean(content.agentName);
  const organizationName = clean(content.organizationName);
  const phone = clean(content.phone);
  const email = clean(content.email);
  const website = clean(content.website);
  if (!agentName) {
    throw new ThanksIoArtworkError("Agent name is required on the Thanks.io back");
  }

  const pad = thanksBleedPadding();
  const address = thanksAddressBlockRect();
  const addressTrimLeft = address.left - pad.left;
  const besideLimit = addressTrimLeft - 12;

  const fields: DesignField[] = [];
  const boxes: Record<string, PixelRect> = {};
  const limitations: string[] = [];
  const included: string[] = [];

  const logoX = ORG_LOGO_LAYOUT.x;
  const logoY = ORG_LOGO_LAYOUT.y;
  const logoW = ORG_LOGO_LAYOUT.width;
  const logoH = ORG_LOGO_LAYOUT.height;

  if (content.hasLogo) {
    fields.push({
      key: "company_logo",
      type: "image",
      x: logoX,
      y: logoY,
      width: logoW,
      height: logoH,
    });
    boxes.organization_logo = trimBox(logoX, logoY, logoW, logoH);
    included.push("organization_logo");
  }

  if (organizationName) {
    const orgX = content.hasLogo
      ? ORG_BRAND_LINE_LAYOUT.x
      : logoX;
    const orgMaxWidth = Math.max(120, besideLimit - orgX);
    const fitted = await fitInBox({
      text: organizationName,
      maxWidth: orgMaxWidth,
      maxHeight: content.hasLogo ? logoH : 72,
      maxLines: 2,
      maxFont: ORG_BRAND_LINE_LAYOUT.fontSize,
      minFont: 16,
      bold: true,
      lineHeight: 1.15,
    });
    if (!fitted) {
      throw new ThanksIoArtworkError(
        `Organization name does not fit without truncation: ${organizationName}`
      );
    }
    const orgY = content.hasLogo
      ? logoY + Math.round((logoH - fitted.height) / 2)
      : logoY;
    fields.push({
      key: "organization_line",
      type: "text",
      x: orgX,
      y: orgY,
      width: orgMaxWidth,
      fontSize: fitted.fontSize,
      color: content.colors.organization,
      align: "left",
      fontWeight: "bold",
      maxLines: fitted.lines.length,
      lineHeight: 1.15,
    });
    boxes.organization_name = trimBox(orgX, orgY, fitted.width, fitted.height);
    included.push("organization_name");
  }

  const headshotX = HEADSHOT_LAYOUT.x;
  const headshotY = HEADSHOT_LAYOUT.y;
  const headshotSize = HEADSHOT_LAYOUT.width;

  if (content.hasHeadshot) {
    fields.push({
      key: "profile_image",
      type: "image",
      x: headshotX,
      y: headshotY,
      width: headshotSize,
      height: headshotSize,
      shape: "circle",
    });
    boxes.agent_headshot = trimBox(headshotX, headshotY, headshotSize, headshotSize);
    included.push("agent_headshot");
  }

  const sepRight = contactSeparatorX() + CONTACT_SEPARATOR_LAYOUT.width;
  const nameX = content.hasHeadshot ? sepRight + NAME_SEP_PAD : headshotX;
  const addressTrimTop = address.top - pad.top;
  const headshotCenterY = headshotY + headshotSize / 2;
  const nameMinY = content.hasHeadshot ? headshotY : logoY + logoH + 16;
  const nameMaxBottom = content.hasHeadshot
    ? headshotY + headshotSize - 8
    : BACK_QR_LAYOUT.qrY - 24;

  async function placeName(options: {
    maxLines: number;
    maxFont: number;
  }): Promise<{ fit: FittedText; x: number; y: number; width: number } | null> {
    for (
      let fontSize = options.maxFont;
      fontSize >= NAME_MIN_FONT;
      fontSize -= 2
    ) {
      const probe = await measureCardText({
        text: agentName,
        fontSize,
        maxWidth: 1600,
        maxLines: options.maxLines,
        bold: true,
        lineHeight: 1.15,
      });
      if (probe.truncated || probe.lines.length === 0) continue;

      const height = probe.height;
      if (height > nameMaxBottom - nameMinY) continue;

      const centeredY = Math.round(headshotCenterY - height / 2);
      const maxYAbovePostal = addressTrimTop - height - 10;
      let nameY = centeredY;
      if (content.hasHeadshot && centeredY + height > addressTrimTop - 4) {
        nameY = Math.min(centeredY, maxYAbovePostal);
      }
      nameY = Math.max(nameMinY, Math.min(nameY, nameMaxBottom - height));

      const rightLimit = trimRightLimitForBand(nameY, nameY + height);
      const maxWidth = Math.max(80, rightLimit - nameX - TEXT_WIDTH_PAD);
      const fitted = await fitInBox({
        text: agentName,
        maxWidth,
        maxHeight: height + 2,
        maxLines: options.maxLines,
        maxFont: fontSize,
        minFont: fontSize,
        bold: true,
        lineHeight: 1.15,
      });
      if (!fitted) continue;

      const finalRight = trimRightLimitForBand(nameY, nameY + fitted.height);
      const finalWidth = Math.max(80, finalRight - nameX - TEXT_WIDTH_PAD);
      if (fitted.width > finalWidth + 1) continue;

      return { fit: fitted, x: nameX, y: nameY, width: finalWidth };
    }
    return null;
  }

  let placed =
    (await placeName({ maxLines: 1, maxFont: NAME_PREFERRED_FONT })) ??
    (await placeName({ maxLines: NAME_MAX_LINES, maxFont: NAME_PREFERRED_FONT }));

  let nameUsesFullWidthBelow = false;
  if (!placed && content.hasHeadshot) {
    const belowWidth = Math.max(120, besideLimit - headshotX - TEXT_WIDTH_PAD);
    const belowFit = await fitInBox({
      text: agentName,
      maxWidth: belowWidth,
      maxHeight: 160,
      maxLines: NAME_MAX_LINES,
      maxFont: NAME_PREFERRED_FONT,
      minFont: NAME_MIN_FONT,
      bold: true,
      lineHeight: 1.15,
    });
    if (belowFit) {
      placed = {
        fit: belowFit,
        x: headshotX,
        y: headshotY + headshotSize + 14,
        width: belowWidth,
      };
      nameUsesFullWidthBelow = true;
    }
  }
  if (!placed) {
    throw new ThanksIoArtworkError(
      `Agent name does not fit without truncation: ${agentName}`
    );
  }

  const nameFit = placed.fit;
  const resolvedNameX = placed.x;
  const resolvedNameY = placed.y;
  const resolvedNameWidth = placed.width;

  fields.push({
    key: "sender_name",
    type: "text",
    x: resolvedNameX,
    y: resolvedNameY,
    width: resolvedNameWidth,
    fontSize: nameFit.fontSize,
    color: content.colors.agent,
    align: "left",
    fontWeight: "bold",
    maxLines: NAME_MAX_LINES,
    lineHeight: 1.15,
  });
  boxes.agent_name = trimBox(
    resolvedNameX,
    resolvedNameY,
    Math.max(nameFit.width, 1),
    nameFit.height
  );
  included.push("agent_name");

  const belowHeadshotTop = Math.max(
    content.hasHeadshot ? headshotY + headshotSize + 20 : resolvedNameY + nameFit.height + 18,
    nameUsesFullWidthBelow ? resolvedNameY + nameFit.height + 16 : 0
  );
  const stackLeft = content.hasHeadshot ? headshotX : resolvedNameX;
  const stackTextX = stackLeft + ICON + ICON_GAP;
  const stackTextWidth = Math.max(80, besideLimit - stackTextX - TEXT_WIDTH_PAD);
  const stackBottom = BACK_QR_LAYOUT.qrY - 16;
  let cursor = belowHeadshotTop;

  const stackRows: Array<{
    id: string;
    key: string;
    text: string;
    required: boolean;
    unbroken: boolean;
  }> = [];
  if (phone) {
    stackRows.push({
      id: "agent_phone",
      key: "phone",
      text: phone,
      required: true,
      unbroken: false,
    });
  }
  if (email) {
    stackRows.push({
      id: "agent_email",
      key: "email_address",
      text: email,
      required: false,
      unbroken: true,
    });
  }
  if (website) {
    stackRows.push({
      id: "agent_website",
      key: "website",
      text: website,
      required: false,
      unbroken: true,
    });
  }

  const stackAvailable = Math.max(0, stackBottom - cursor);
  let sharedContactFont = CONTACT_MIN_FONT;
  if (stackRows.length > 0 && stackTextWidth >= 80) {
    for (let fontSize = CONTACT_MAX_FONT; fontSize >= CONTACT_MIN_FONT; fontSize -= 2) {
      let totalHeight = 0;
      let fitsAll = true;
      for (let i = 0; i < stackRows.length; i += 1) {
        const row = stackRows[i]!;
        const measured = await fitInBox({
          text: row.text,
          maxWidth: stackTextWidth,
          maxHeight: Math.max(24, stackAvailable),
          maxLines: CONTACT_MAX_LINES,
          maxFont: fontSize,
          minFont: fontSize,
          lineHeight: 1.25,
          unbroken: row.unbroken,
        });
        if (!measured) {
          fitsAll = false;
          break;
        }
        totalHeight += Math.max(ICON, measured.height);
        if (i < stackRows.length - 1) totalHeight += CONTACT_STACK_GAP;
      }
      if (fitsAll && totalHeight <= stackAvailable) {
        sharedContactFont = fontSize;
        break;
      }
    }
  }

  for (const row of stackRows) {
    const room = stackBottom - cursor;
    const fitted =
      stackTextWidth >= 80 && room >= 20
        ? await fitInBox({
            text: row.text,
            maxWidth: stackTextWidth,
            maxHeight: room,
            maxLines: CONTACT_MAX_LINES,
            maxFont: sharedContactFont,
            minFont: CONTACT_MIN_FONT,
            lineHeight: 1.25,
            unbroken: row.unbroken,
          })
        : null;
    if (!fitted) {
      const message = `${row.id.split("_").join(" ")} does not fit below the headshot`;
      if (row.required) throw new ThanksIoArtworkError(message);
      limitations.push(message);
      continue;
    }
    fields.push({
      key: row.key,
      type: "text",
      x: stackTextX,
      y: cursor,
      width: stackTextWidth,
      fontSize: fitted.fontSize,
      color: content.colors.detail,
      align: "left",
      maxLines: CONTACT_MAX_LINES,
      lineHeight: 1.25,
      textWrap: row.unbroken ? "unbroken" : "words",
    });
    boxes[row.id] = contactBox(stackTextX, cursor, fitted);
    included.push(row.id);
    cursor += Math.max(ICON, fitted.height) + CONTACT_STACK_GAP;
  }

  fields.push({
    key: "qr_code",
    type: "qr",
    x: BACK_QR_LAYOUT.qrX,
    y: BACK_QR_LAYOUT.qrY,
    size: BACK_QR_LAYOUT.size,
    width: BACK_QR_LAYOUT.size,
    height: BACK_QR_LAYOUT.size,
  });
  boxes.everlia_qr = trimBox(
    BACK_QR_LAYOUT.qrX,
    BACK_QR_LAYOUT.qrY,
    BACK_QR_LAYOUT.size,
    BACK_QR_LAYOUT.size
  );
  included.push("everlia_qr");

  const scanX = BACK_QR_LAYOUT.qrX + BACK_QR_LAYOUT.size + 20;
  const scanWidth = Math.max(80, besideLimit - scanX);
  const scanFit = await fitInBox({
    text: "Scan to connect",
    maxWidth: scanWidth,
    maxHeight: 36,
    maxLines: 1,
    maxFont: 22,
    minFont: 16,
    lineHeight: 1.2,
  });

  let poweredBy: ComposeLayoutOptions["poweredBy"] = null;
  if (!scanFit) {
    limitations.push("Scan to connect label does not fit beside the QR code");
  } else {
    const poweredH = POWERED_BY_LAYOUT.height;
    const poweredGap = 8;
    const scanY =
      BACK_QR_LAYOUT.qrY +
      Math.round((BACK_QR_LAYOUT.size - scanFit.height) / 2);
    fields.push({
      key: "scan_to_connect",
      type: "text",
      x: scanX,
      y: scanY,
      width: scanWidth,
      fontSize: scanFit.fontSize,
      color: content.colors.detail,
      align: "left",
      maxLines: 1,
      lineHeight: 1.2,
    });
    boxes.scan_to_connect = trimBox(scanX, scanY, scanFit.width, scanFit.height);
    included.push("scan_to_connect");

    const poweredX = scanX;
    const poweredY = scanY + scanFit.height + poweredGap;
    const poweredW = Math.min(460, besideLimit - poweredX);
    if (poweredW >= 280 && poweredY + poweredH <= 1176) {
      poweredBy = { x: poweredX, y: poweredY, width: poweredW, height: poweredH };
      boxes.powered_by = trimBox(poweredX, poweredY, poweredW, poweredH);
      included.push("powered_by");
    } else {
      limitations.push("Powered by Everlia does not fit beside the QR code");
    }
  }

  const safe = thanksSafeRect();
  const ids = Object.keys(boxes);
  for (const id of ids) {
    const box = boxes[id]!;
    if (rectsIntersect(box, address)) {
      throw new ThanksIoArtworkError(
        `${id} intersects the documented Thanks.io address and postage block`
      );
    }
    if (
      box.left < safe.left ||
      box.top < safe.top ||
      box.left + box.width > safe.left + safe.width ||
      box.top + box.height > safe.top + safe.height
    ) {
      throw new ThanksIoArtworkError(`${id} is outside the Thanks.io safe area`);
    }
  }

  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = ids[i]!;
      const b = ids[j]!;
      if (rectsIntersect(boxes[a]!, boxes[b]!)) {
        throw new ThanksIoArtworkError(`${a} overlaps ${b}`);
      }
    }
  }

  if (
    boxes.agent_phone &&
    boxes.agent_headshot &&
    boxes.agent_phone.top <
      boxes.agent_headshot.top + boxes.agent_headshot.height
  ) {
    throw new ThanksIoArtworkError("Agent phone overlaps the agent headshot");
  }

  return {
    fields,
    composeLayout: {
      contactIconLeftOfField: true,
      contactIconSize: ICON,
      contactIconCenterOnTextBlock: true,
      drawOrganizationLineAsText: true,
      drawSenderNameAsText: true,
      preserveFieldPositions: true,
      poweredBy,
    },
    boxes,
    limitations,
    included,
    approach: "A+",
    handwritingReserve: null,
  };
}

function contactBox(textX: number, textY: number, fitted: FittedText): PixelRect {
  const iconTop = textY + Math.round((fitted.fontSize - ICON) / 2);
  const top = Math.min(textY, iconTop);
  const bottom = Math.max(textY + fitted.height, iconTop + ICON);
  return trimBox(textX - ICON - ICON_GAP, top, ICON + ICON_GAP + fitted.width, bottom - top);
}
