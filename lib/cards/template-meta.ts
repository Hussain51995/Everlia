import type {
  BackChromeColors,
  DesignConfig,
  DesignField,
} from "@/lib/types/cards";

export type TemplateMeta = {
  accentColor: string;
  headingColor: string;
  dearColor: string;
  bodyColor: string;
  lightTextColor?: string;
  footerNote?: string;
  backChrome?: BackChromeColors;
  textShadowColor?: string;
  textOverlayColor?: string;
  textOverlayOpacity?: number;
};

export const DEFAULT_TEMPLATE_META: TemplateMeta = {
  accentColor: "#8A5635",
  headingColor: "#302820",
  dearColor: "#302820",
  bodyColor: "#665447",
  lightTextColor: "#FFF9F0",
};

export const TEMPLATE_META: Record<string, TemplateMeta> = {
  "design-1": {
    accentColor: "#80502E",
    headingColor: "#30251F",
    dearColor: "#80502E",
    bodyColor: "#493B32",
    lightTextColor: "#FFF3E6",
    textOverlayColor: "#FFF3E6",
    textOverlayOpacity: 0.18,
    backChrome: {
      iconBackground: "#80502E",
      iconForeground: "#FFF3E6",
      divider: "#A58B76",
      qrDark: "#30251F",
      qrLight: "#FFFFFF",
      poweredBy: "#493B32",
      footerBackground: "#FFF3E6",
      headshotBorder: "#FFF3E6",
    },
  },
  "design-2": {
    accentColor: "#103D59",
    headingColor: "#06263D",
    dearColor: "#103D59",
    bodyColor: "#123247",
    lightTextColor: "#E8F5FF",
    textOverlayColor: "#E8F5FF",
    textOverlayOpacity: 0.2,
    backChrome: {
      iconBackground: "#103D59",
      iconForeground: "#FFFFFF",
      divider: "#A9CDE3",
      qrDark: "#082D47",
      qrLight: "#FFFFFF",
      poweredBy: "#163B54",
    },
  },
  "design-3": {
    accentColor: "#542C35",
    headingColor: "#FFF5E9",
    dearColor: "#FFE2B8",
    bodyColor: "#FFF8F2",
    lightTextColor: "#FFF8F2",
    textShadowColor: "#211522",
    textOverlayColor: "#211522",
    textOverlayOpacity: 0.5,
    backChrome: {
      iconBackground: "#542C35",
      iconForeground: "#FFE2B8",
      divider: "#D9BBA5",
      qrDark: "#321C25",
      qrLight: "#FFFFFF",
      poweredBy: "#542C35",
    },
  },
  "design-4": {
    accentColor: "#073B4C",
    headingColor: "#F5FFFC",
    dearColor: "#A7F3D0",
    bodyColor: "#E8F5F2",
    lightTextColor: "#E8F5F2",
    textShadowColor: "#061B29",
    textOverlayColor: "#061B29",
    textOverlayOpacity: 0.3,
    backChrome: {
      iconBackground: "#073B4C",
      iconForeground: "#A7F3D0",
      divider: "#8FBFBE",
      qrDark: "#000000",
      qrLight: "#FFFFFF",
      poweredBy: "#073B4C",
      footerBackground: "#E8F5F2",
    },
  },
};

const FORCED_BACK_PALETTE_SLUGS = new Set([
  "design-1",
  "design-2",
  "design-3",
  "design-4",
]);

const FORCED_FRONT_PALETTE_SLUGS = new Set([
  "design-1",
  "design-2",
  "design-3",
  "design-4",
]);

const SLUG_BACK_TEXT_COLORS: Record<
  string,
  { name: string; detail: string }
> = {
  "design-1": { name: "#30251F", detail: "#493B32" },
  "design-2": { name: "#FFFFFF", detail: "#F0F7FF" },
  "design-3": { name: "#FFF5E9", detail: "#FFF8F2" },
  "design-4": { name: "#F5FFFC", detail: "#E8F5F2" },
};

const SLUG_FRONT_TEXT_COLORS: Record<
  string,
  { heading: string; dear: string; body: string }
> = {
  "design-1": {
    heading: "#30251F",
    dear: "#80502E",
    body: "#493B32",
  },
  "design-2": {
    heading: "#06263D",
    dear: "#103D59",
    body: "#123247",
  },
  "design-3": {
    heading: "#FFF5E9",
    dear: "#FFE2B8",
    body: "#FFF8F2",
  },
  "design-4": {
    heading: "#F5FFFC",
    dear: "#A7F3D0",
    body: "#E8F5F2",
  },
};

function fieldColor(fields: DesignField[], key: string): string | undefined {
  return fields.find((f) => f.key === key && f.type === "text")?.color;
}

export function metaFromDesignConfig(
  designConfig: DesignConfig | null | undefined,
  side: "front" | "back",
  slugFallback?: string
): TemplateMeta {
  const fallback =
    (slugFallback ? TEMPLATE_META[slugFallback] : undefined) ??
    DEFAULT_TEMPLATE_META;
  const fields = designConfig?.[side]?.fields ?? [];
  if (!fields.length) {
    return {
      ...fallback,
      backChrome: designConfig?.backChrome ?? fallback.backChrome,
    };
  }

  if (side === "front") {
    if (slugFallback && FORCED_FRONT_PALETTE_SLUGS.has(slugFallback)) {
      const front = SLUG_FRONT_TEXT_COLORS[slugFallback];
      return {
        ...fallback,
        headingColor: front?.heading ?? fallback.headingColor,
        dearColor: front?.dear ?? fallback.dearColor,
        bodyColor: front?.body ?? fallback.bodyColor,
        backChrome: designConfig?.backChrome ?? fallback.backChrome,
      };
    }
    return {
      accentColor:
        fieldColor(fields, "website") ??
        fieldColor(fields, "footer_note") ??
        fallback.accentColor,
      headingColor:
        fieldColor(fields, "occasion_heading") ?? fallback.headingColor,
      dearColor: fieldColor(fields, "customer_name") ?? fallback.dearColor,
      bodyColor: fieldColor(fields, "personal_message") ?? fallback.bodyColor,
      lightTextColor: fallback.lightTextColor,
      textShadowColor: fallback.textShadowColor,
      textOverlayColor: fallback.textOverlayColor,
      textOverlayOpacity: fallback.textOverlayOpacity,
      backChrome: designConfig?.backChrome ?? fallback.backChrome,
    };
  }

  if (slugFallback && FORCED_BACK_PALETTE_SLUGS.has(slugFallback)) {
    const back = SLUG_BACK_TEXT_COLORS[slugFallback];
    return {
      accentColor: fallback.accentColor,
      headingColor: back?.name ?? fallback.headingColor,
      dearColor: back?.name ?? fallback.dearColor,
      bodyColor: back?.detail ?? fallback.bodyColor,
      lightTextColor: fallback.lightTextColor,
      textShadowColor: fallback.textShadowColor,
      textOverlayColor: fallback.textOverlayColor,
      textOverlayOpacity: fallback.textOverlayOpacity,
      backChrome: designConfig?.backChrome ?? fallback.backChrome,
    };
  }

  return {
    accentColor: fieldColor(fields, "website") ?? fallback.accentColor,
    headingColor: fieldColor(fields, "sender_name") ?? fallback.headingColor,
    dearColor: fieldColor(fields, "sender_name") ?? fallback.dearColor,
    bodyColor:
      fieldColor(fields, "phone") ??
      fieldColor(fields, "email_address") ??
      fieldColor(fields, "website") ??
      fallback.bodyColor,
    lightTextColor: fallback.lightTextColor,
    textShadowColor: fallback.textShadowColor,
    textOverlayColor: fallback.textOverlayColor,
    textOverlayOpacity: fallback.textOverlayOpacity,
    backChrome: designConfig?.backChrome ?? fallback.backChrome,
  };
}

export function getTemplateMeta(slug: string): TemplateMeta {
  return TEMPLATE_META[slug] ?? DEFAULT_TEMPLATE_META;
}

export function resolveBackChrome(
  designConfig: DesignConfig | null | undefined,
  slugFallback?: string
): BackChromeColors {
  return {
    ...(slugFallback ? TEMPLATE_META[slugFallback]?.backChrome : undefined),
    ...designConfig?.backChrome,
  };
}

export function applySlugBackFieldColors(
  fields: DesignField[],
  slug?: string | null
): DesignField[] {
  if (!slug) return fields;
  const colors = SLUG_BACK_TEXT_COLORS[slug];
  if (!colors) return fields;
  return fields.map((field) => {
    if (field.type !== "text") return field;
    if (field.key === "organization_line" || field.key === "sender_name") {
      return { ...field, color: colors.name };
    }
    if (
      field.key === "phone" ||
      field.key === "email_address" ||
      field.key === "website"
    ) {
      return { ...field, color: colors.detail };
    }
    return field;
  });
}

export function applySlugFrontFieldColors(
  fields: DesignField[],
  slug?: string | null
): DesignField[] {
  if (!slug) return fields;
  const colors = SLUG_FRONT_TEXT_COLORS[slug];
  if (!colors) return fields;
  return fields.map((field) => {
    if (field.type !== "text") return field;
    if (field.key === "occasion_heading") {
      return { ...field, color: colors.heading };
    }
    if (field.key === "customer_name") {
      return { ...field, color: colors.dear };
    }
    if (field.key === "personal_message") {
      return { ...field, color: colors.body };
    }
    return field;
  });
}
