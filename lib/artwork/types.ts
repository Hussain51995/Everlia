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
  bottomMargin: 48,
  qrY: POSTCARD_HEIGHT - 160 - 48,
} as const;

export const POWERED_BY_LAYOUT = {
  width: 520,
  height: 56,
  bottomMargin: 44,
  x: Math.round((POSTCARD_WIDTH - 520) / 2),
  y: POSTCARD_HEIGHT - 56 - 44,
} as const;

export const ORG_LOGO_LAYOUT = {
  x: 80,
  y: 56,
  width: 88,
  height: 88,
  gap: 20,
} as const;

export const HEADSHOT_LAYOUT = {
  x: ORG_LOGO_LAYOUT.x,
  width: ORG_LOGO_LAYOUT.width,
  height: ORG_LOGO_LAYOUT.height,
  gap: ORG_LOGO_LAYOUT.gap,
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
  headshotToPhoneGap: 20,
} as const;

const SENDER_CONTACT_KEYS = [
  "sender_name",
  "phone",
  "email_address",
  "website",
] as const;

export function normalizeBackQrFields(fields: DesignField[]): DesignField[] {
  const { size, qrX, qrY } = BACK_QR_LAYOUT;

  let hasCompanyLogo = false;
  let hasOrganizationLine = false;
  let hasProfileImage = false;
  let brandColor: string | undefined;
  let senderColor: string | undefined;
  let accentColor: string | undefined;

  const withoutTitle = fields.filter((field) => field.key !== "sender_title");

  const contactStartY = ORG_LOGO_LAYOUT.y + ORG_LOGO_LAYOUT.height + 24;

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
    if (field.key === "profile_image" && field.type === "image") {
      hasProfileImage = true;
      return {
        ...field,
        x: HEADSHOT_LAYOUT.x,
        y: contactStartY,
        width: HEADSHOT_LAYOUT.width,
        height: HEADSHOT_LAYOUT.height,
        shape: "circle" as const,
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
  if (!hasProfileImage) {
    mapped.push({
      key: "profile_image",
      type: "image",
      x: HEADSHOT_LAYOUT.x,
      y: contactStartY,
      width: HEADSHOT_LAYOUT.width,
      height: HEADSHOT_LAYOUT.height,
      shape: "circle",
      label: "Sender headshot",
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

  const nameFontSize = SENDER_CONTACT_LAYOUT.nameFontSize;
  const nameBesideHeadshotX =
    HEADSHOT_LAYOUT.x + HEADSHOT_LAYOUT.width + HEADSHOT_LAYOUT.gap;
  const nameBesideHeadshotY =
    contactStartY + Math.round((HEADSHOT_LAYOUT.height - nameFontSize) / 2);
  const detailsX = nameBesideHeadshotX;
  const phoneY =
    contactStartY +
    HEADSHOT_LAYOUT.height +
    SENDER_CONTACT_LAYOUT.headshotToPhoneGap;
  const contactY: Record<(typeof SENDER_CONTACT_KEYS)[number], number> = {
    sender_name: nameBesideHeadshotY,
    phone: phoneY,
    email_address: phoneY + SENDER_CONTACT_LAYOUT.detailGap,
    website: phoneY + SENDER_CONTACT_LAYOUT.detailGap * 2,
  };

  const withContact = mapped.map((field) => {
    if (field.key === "sender_name" && field.type === "text") {
      return {
        ...field,
        x: nameBesideHeadshotX,
        y: contactY.sender_name,
        width: SENDER_CONTACT_LAYOUT.width - (nameBesideHeadshotX - SENDER_CONTACT_LAYOUT.x),
        fontSize: field.fontSize ?? nameFontSize,
        maxLines: field.maxLines ?? SENDER_CONTACT_LAYOUT.nameMaxLines,
      };
    }
    if (field.key === "phone" && field.type === "text") {
      return {
        ...field,
        x: detailsX,
        y: contactY.phone,
        width: SENDER_CONTACT_LAYOUT.width - (detailsX - SENDER_CONTACT_LAYOUT.x),
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize,
        maxLines: 1,
      };
    }
    if (field.key === "email_address" && field.type === "text") {
      return {
        ...field,
        x: detailsX,
        y: contactY.email_address,
        width: SENDER_CONTACT_LAYOUT.width - (detailsX - SENDER_CONTACT_LAYOUT.x),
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
        x: detailsX,
        y: contactY.website,
        width: SENDER_CONTACT_LAYOUT.width - (detailsX - SENDER_CONTACT_LAYOUT.x),
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize,
        color: detailColor,
        maxLines: 1,
      };
    }
    return field;
  });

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
