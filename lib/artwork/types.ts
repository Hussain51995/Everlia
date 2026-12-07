import type { DesignConfig, DesignField } from "@/lib/types/cards";

export const POSTCARD_WIDTH = 1800;
export const POSTCARD_HEIGHT = 1200;
export const POSTCARD_DPI = 300;

export const POSTCARD_TRIM_INCHES = { width: 6, height: 4 } as const;

export const POSTCARD_PDF_WIDTH_PT = 6.25 * 72;
export const POSTCARD_PDF_HEIGHT_PT = 4.25 * 72;

export const BACK_QR_LAYOUT = {
  size: 160,
  qrX: 80,
  qrY: 520,
  gapAboveQr: 36,
  brandGapX: 24,
  brandOffsetY: 28,
  brandW: 380,
  brandH: 96,
} as const;

export const ORG_LOGO_LAYOUT = {
  x: 80,
  y: 56,
  width: 88,
  height: 88,
  gap: 20,
} as const;

export const ORG_BRAND_LINE_LAYOUT = {
  x: ORG_LOGO_LAYOUT.x + ORG_LOGO_LAYOUT.width + ORG_LOGO_LAYOUT.gap,
  y:
    ORG_LOGO_LAYOUT.y +
    Math.round((ORG_LOGO_LAYOUT.height - 28) / 2),
  width: 700,
  fontSize: 28,
} as const;

export const SENDER_CONTACT_LAYOUT = {
  x: 80,
  width: 820,
  nameFontSize: 34,
  nameMaxLines: 2,
  detailFontSize: 22,
  nameToPhoneGap: 52,
  detailGap: 44,
} as const;

const SENDER_CONTACT_KEYS = [
  "sender_name",
  "phone",
  "email_address",
  "website",
] as const;

function estimateTextBlockHeight(field: DesignField): number {
  const fontSize = field.fontSize ?? 24;
  const maxLines = field.maxLines ?? 1;
  const lineHeight = field.lineHeight ?? 1.2;
  return Math.ceil(fontSize * lineHeight * maxLines);
}

export function normalizeBackQrFields(fields: DesignField[]): DesignField[] {
  const { size, qrX, gapAboveQr } = BACK_QR_LAYOUT;

  let hasCompanyLogo = false;
  let hasOrganizationLine = false;
  let brandColor: string | undefined;
  let senderColor: string | undefined;
  let accentColor: string | undefined;

  const withoutTitle = fields.filter((field) => field.key !== "sender_title");

  const mapped = withoutTitle.map((field) => {
    if (field.key === "company_logo" && field.type === "image") {
      hasCompanyLogo = true;
      brandColor = field.color ?? brandColor;
      return {
        ...field,
        x: ORG_LOGO_LAYOUT.x,
        y: ORG_LOGO_LAYOUT.y,
        width: ORG_LOGO_LAYOUT.width,
        height: ORG_LOGO_LAYOUT.height,
      };
    }
    if (field.key === "organization_line" && field.type === "text") {
      hasOrganizationLine = true;
      return {
        ...field,
        x: ORG_BRAND_LINE_LAYOUT.x,
        y: ORG_BRAND_LINE_LAYOUT.y,
        width: ORG_BRAND_LINE_LAYOUT.width,
        fontSize: field.fontSize ?? ORG_BRAND_LINE_LAYOUT.fontSize,
        align: "left" as const,
        maxLines: 1,
        fontWeight: field.fontWeight ?? "bold",
      };
    }
    if (field.key === "sender_name") {
      senderColor = field.color ?? senderColor;
    }
    if (field.key === "website") {
      accentColor = field.color ?? accentColor;
    }
    return field;
  });

  if (!hasCompanyLogo) {
    mapped.push({
      key: "company_logo",
      type: "image",
      x: ORG_LOGO_LAYOUT.x,
      y: ORG_LOGO_LAYOUT.y,
      width: ORG_LOGO_LAYOUT.width,
      height: ORG_LOGO_LAYOUT.height,
      color: brandColor ?? accentColor,
      label: "Organization logo",
    });
  }
  const contactTextColor =
    mapped.find((f) => f.key === "phone" && f.type === "text")?.color ??
    mapped.find((f) => f.key === "email_address" && f.type === "text")?.color ??
    mapped.find((f) => f.key === "website" && f.type === "text")?.color ??
    senderColor;

  if (!hasOrganizationLine) {
    mapped.push({
      key: "organization_line",
      type: "text",
      x: ORG_BRAND_LINE_LAYOUT.x,
      y: ORG_BRAND_LINE_LAYOUT.y,
      width: ORG_BRAND_LINE_LAYOUT.width,
      fontSize: ORG_BRAND_LINE_LAYOUT.fontSize,
      color: contactTextColor,
      align: "left",
      fontWeight: "bold",
      maxLines: 1,
      label: "Organization name and industry",
    });
  } else {
    for (let i = 0; i < mapped.length; i++) {
      const field = mapped[i];
      if (field?.key === "organization_line" && field.type === "text") {
        mapped[i] = { ...field, color: contactTextColor ?? field.color };
      }
    }
  }

  const contactStartY = ORG_LOGO_LAYOUT.y + ORG_LOGO_LAYOUT.height + 24;
  const contactY: Record<(typeof SENDER_CONTACT_KEYS)[number], number> = {
    sender_name: contactStartY,
    phone:
      contactStartY +
      SENDER_CONTACT_LAYOUT.nameToPhoneGap +
      Math.round(
        SENDER_CONTACT_LAYOUT.nameFontSize *
          1.2 *
          (SENDER_CONTACT_LAYOUT.nameMaxLines - 1)
      ),
    email_address: 0,
    website: 0,
  };
  contactY.email_address =
    contactY.phone + SENDER_CONTACT_LAYOUT.detailGap;
  contactY.website =
    contactY.email_address + SENDER_CONTACT_LAYOUT.detailGap;

  const withContact = mapped.map((field) => {
    if (field.key === "sender_name" && field.type === "text") {
      return {
        ...field,
        x: SENDER_CONTACT_LAYOUT.x,
        y: contactY.sender_name,
        width: SENDER_CONTACT_LAYOUT.width,
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.nameFontSize,
        maxLines: field.maxLines ?? SENDER_CONTACT_LAYOUT.nameMaxLines,
      };
    }
    if (field.key === "phone" && field.type === "text") {
      return {
        ...field,
        x: SENDER_CONTACT_LAYOUT.x,
        y: contactY.phone,
        width: SENDER_CONTACT_LAYOUT.width,
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize,
        maxLines: 1,
      };
    }
    if (field.key === "email_address" && field.type === "text") {
      return {
        ...field,
        x: SENDER_CONTACT_LAYOUT.x,
        y: contactY.email_address,
        width: SENDER_CONTACT_LAYOUT.width,
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize,
        maxLines: 1,
      };
    }
    if (field.key === "website" && field.type === "text") {
      const detailColor =
        mapped.find((f) => f.key === "phone" && f.type === "text")?.color ??
        mapped.find((f) => f.key === "email_address" && f.type === "text")
          ?.color ??
        field.color;
      return {
        ...field,
        x: SENDER_CONTACT_LAYOUT.x,
        y: contactY.website,
        width: SENDER_CONTACT_LAYOUT.width,
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize,
        color: detailColor,
        maxLines: 1,
      };
    }
    return field;
  });

  let contactBottom = contactStartY;
  for (const field of withContact) {
    if (
      field.type === "text" &&
      (SENDER_CONTACT_KEYS as readonly string[]).includes(field.key)
    ) {
      contactBottom = Math.max(
        contactBottom,
        field.y + estimateTextBlockHeight(field)
      );
    }
  }

  const qrY = Math.min(
    POSTCARD_HEIGHT - size - 40,
    contactBottom + gapAboveQr
  );

  let hasQr = false;
  const withQr = withContact.map((field) => {
    if (field.key === "qr_code" && field.type === "qr") {
      hasQr = true;
      return {
        ...field,
        x: qrX,
        y: qrY,
        size,
        width: size,
        height: size,
      };
    }
    return field;
  });

  if (!hasQr) {
    withQr.push({
      key: "qr_code",
      type: "qr",
      x: qrX,
      y: qrY,
      size,
      width: size,
      height: size,
      label: "QR code",
    });
  }

  return withQr.map((field) => {
    if (field.key === "company_logo" && !field.color && accentColor) {
      return { ...field, color: accentColor };
    }
    return field;
  });
}

export function everliaBrandRectFromQr(qr: {
  x: number;
  y: number;
  size?: number;
  width?: number;
}): { x: number; y: number; width: number; height: number } {
  const qrSize = qr.size ?? qr.width ?? BACK_QR_LAYOUT.size;
  return {
    x: qr.x + qrSize + BACK_QR_LAYOUT.brandGapX,
    y: qr.y + BACK_QR_LAYOUT.brandOffsetY,
    width: BACK_QR_LAYOUT.brandW,
    height: BACK_QR_LAYOUT.brandH,
  };
}

export function defaultDesignConfig(
  frontFields: DesignField[],
  backFields: DesignField[]
): DesignConfig {
  return {
    width: POSTCARD_WIDTH,
    height: POSTCARD_HEIGHT,
    dpi: POSTCARD_DPI,
    orientation: "landscape",
    front: { fields: frontFields },
    back: { fields: backFields },
  };
}

export function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function wrapText(text: string, maxCharsPerLine: number, maxLines: number) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  }

  if (lines.length > maxLines) {
    return lines.slice(0, maxLines);
  }

  return lines;
}
