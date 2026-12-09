import type {
  BackChromeColors,
  DesignConfig,
  DesignField,
} from "@/lib/types/cards";

export const POSTCARD_WIDTH = 1800;
export const POSTCARD_HEIGHT = 1200;
export const POSTCARD_DPI = 300;

export const POSTCARD_TRIM_INCHES = { width: 6, height: 4 } as const;

export const POSTCARD_PDF_WIDTH_PT = 6.25 * 72;
export const POSTCARD_PDF_HEIGHT_PT = 4.25 * 72;

export const BACK_QR_LAYOUT = {
  size: 160,
  qrX: 80,
  bottomMargin: 44,
  qrY: 996,
} as const;

export const POWERED_BY_LAYOUT = {
  width: 548,
  height: 62,
  bottomMargin: 48,
  x: 626,
  y: 1090,
} as const;

export const ORG_LOGO_LAYOUT = {
  x: 90,
  y: 70,
  width: 96,
  height: 96,
  gap: 20,
} as const;

export const HEADSHOT_LAYOUT = {
  x: 110,
  y: 210,
  width: 452,
  height: 452,
  photoSize: 420,
  borderWidth: 16,
  gap: 28,
} as const;

export const CONTACT_SEPARATOR_LAYOUT = {
  width: 2,
  insetFromHeadshot: 18,
  topInset: 20,
  bottomInset: 20,
} as const;

export const CONTACT_ICON_LAYOUT = {
  size: 44,
  gap: 16,
} as const;

export const ORG_BRAND_LINE_LAYOUT = {
  x: ORG_LOGO_LAYOUT.x + ORG_LOGO_LAYOUT.width + ORG_LOGO_LAYOUT.gap,
  y:
    ORG_LOGO_LAYOUT.y +
    Math.round((ORG_LOGO_LAYOUT.height - 28) / 2),
  width: 700,
  fontSize: 28,
} as const;

const CONTACT_COLUMN_X = 660;

export const SENDER_CONTACT_LAYOUT = {
  x: 110,
  detailsX: CONTACT_COLUMN_X,
  textWidth: 1000,
  nameFontSize: 64,
  nameMaxLines: 2,
  nameTopInset: 56,
  detailFontSize: 32,
  nameToPhoneGap: 88,
  detailGap: 80,
  iconSize: CONTACT_ICON_LAYOUT.size,
  iconGap: CONTACT_ICON_LAYOUT.gap,
  iconX: CONTACT_COLUMN_X - CONTACT_ICON_LAYOUT.size - CONTACT_ICON_LAYOUT.gap,
} as const;

const SENDER_CONTACT_KEYS = [
  "sender_name",
  "phone",
  "email_address",
  "website",
] as const;

export function headshotOuterRight(): number {
  return HEADSHOT_LAYOUT.x + HEADSHOT_LAYOUT.width;
}

export function contactSeparatorX(): number {
  return (
    headshotOuterRight() + CONTACT_SEPARATOR_LAYOUT.insetFromHeadshot
  );
}

export function contactStackYs() {
  const nameY = HEADSHOT_LAYOUT.y + SENDER_CONTACT_LAYOUT.nameTopInset;
  const phone = nameY + SENDER_CONTACT_LAYOUT.nameFontSize + 36;
  return {
    sender_name: nameY,
    phone,
    email_address: phone + SENDER_CONTACT_LAYOUT.detailGap,
    website: phone + SENDER_CONTACT_LAYOUT.detailGap * 2,
  } as const satisfies Record<(typeof SENDER_CONTACT_KEYS)[number], number>;
}

export function normalizeBackQrFields(fields: DesignField[]): DesignField[] {
  const { size, qrX, qrY } = BACK_QR_LAYOUT;

  let hasCompanyLogo = false;
  let hasOrganizationLine = false;
  let hasProfileImage = false;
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
    if (field.key === "profile_image" && field.type === "image") {
      hasProfileImage = true;
      return {
        ...field,
        x: HEADSHOT_LAYOUT.x,
        y: HEADSHOT_LAYOUT.y,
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
      y: HEADSHOT_LAYOUT.y,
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

  const organizationColor = senderColor ?? contactTextColor;

  if (!hasOrganizationLine) {
    mapped.push({
      key: "organization_line",
      type: "text",
      x: ORG_BRAND_LINE_LAYOUT.x,
      y: ORG_BRAND_LINE_LAYOUT.y,
      width: ORG_BRAND_LINE_LAYOUT.width,
      fontSize: ORG_BRAND_LINE_LAYOUT.fontSize,
      color: organizationColor,
      align: "left",
      fontWeight: "bold",
      maxLines: 1,
      label: "Organization name and industry",
    });
  } else {
    for (let i = 0; i < mapped.length; i++) {
      const field = mapped[i];
      if (field?.key === "organization_line" && field.type === "text") {
        mapped[i] = {
          ...field,
          color: field.color ?? organizationColor,
        };
      }
    }
  }

  const nameFontSize = SENDER_CONTACT_LAYOUT.nameFontSize;
  const detailsX = SENDER_CONTACT_LAYOUT.detailsX;
  const contactY = contactStackYs();
  const textWidth = SENDER_CONTACT_LAYOUT.textWidth;

  const withContact = mapped.map((field) => {
    if (field.key === "sender_name" && field.type === "text") {
      return {
        ...field,
        x: detailsX,
        y: contactY.sender_name,
        width: textWidth,
        fontSize: field.fontSize ?? nameFontSize,
        maxLines: field.maxLines ?? SENDER_CONTACT_LAYOUT.nameMaxLines,
      };
    }
    if (field.key === "phone" && field.type === "text") {
      return {
        ...field,
        x: detailsX,
        y: contactY.phone,
        width: textWidth,
        fontSize: field.fontSize ?? SENDER_CONTACT_LAYOUT.detailFontSize,
        maxLines: 1,
      };
    }
    if (field.key === "email_address" && field.type === "text") {
      return {
        ...field,
        x: detailsX,
        y: contactY.email_address,
        width: textWidth,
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
        width: textWidth,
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
  backFields: DesignField[],
  backChrome?: BackChromeColors
): DesignConfig {
  return {
    width: POSTCARD_WIDTH,
    height: POSTCARD_HEIGHT,
    dpi: POSTCARD_DPI,
    orientation: "landscape",
    front: { fields: frontFields },
    back: { fields: backFields },
    ...(backChrome ? { backChrome } : {}),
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
