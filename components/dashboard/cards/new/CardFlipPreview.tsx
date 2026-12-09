"use client";

import type { CardTemplate } from "@/lib/types/cards";
import { metaFromDesignConfig } from "@/lib/cards/template-meta";
import { poweredByInkColor } from "@/lib/artwork/ink-color";
import {
  BACK_QR_LAYOUT,
  CONTACT_SEPARATOR_LAYOUT,
  HEADSHOT_LAYOUT,
  ORG_BRAND_LINE_LAYOUT,
  ORG_LOGO_LAYOUT,
  POSTCARD_HEIGHT,
  POSTCARD_WIDTH,
  POWERED_BY_LAYOUT,
  SENDER_CONTACT_LAYOUT,
  contactSeparatorX,
  contactStackYs,
} from "@/lib/artwork/types";
import type { CardSide } from "./types";

type CardFlipPreviewProps = {
  template: CardTemplate;
  activeSide: CardSide;
  customerName: string;
  occasionHeading?: string;
  previewMessage: string;
  senderName: string;
  phone: string;
  emailAddress: string;
  website: string;
  organizationLogoUrl?: string | null;
  organizationBrandLine?: string | null;
  profileImageUrl?: string | null;
};

function dearLine(customerName: string): string | null {
  const trimmed = customerName.trim();
  if (!trimmed) return null;
  if (/^dear\s+/i.test(trimmed)) return trimmed;
  const first = trimmed.split(/\s+/).filter(Boolean)[0];
  return first ? `Dear ${first}` : null;
}

function pctX(x: number) {
  return `${(x / POSTCARD_WIDTH) * 100}%`;
}

function pctY(y: number) {
  return `${(y / POSTCARD_HEIGHT) * 100}%`;
}

function pctW(w: number) {
  return `${(w / POSTCARD_WIDTH) * 100}%`;
}

function pctH(h: number) {
  return `${(h / POSTCARD_HEIGHT) * 100}%`;
}

function printPx(size: number) {
  return `calc(${size} * 100cqi / ${POSTCARD_WIDTH})`;
}

function ContactIcon({
  kind,
  background,
  foreground = "#FFFFFF",
  size,
}: {
  kind: "phone" | "email" | "website";
  background: string;
  foreground?: string;
  size: number;
}) {
  const sw = Math.max(1.2, size * 0.08);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden
      className="h-full w-full shrink-0"
    >
      <circle cx={size / 2} cy={size / 2} r={size / 2} fill={background} />
      {kind === "phone" ? (
        <path
          d={`M${size * 0.32} ${size * 0.56}
            c${size * 0.02}-${size * 0.22} ${size * 0.14}-${size * 0.32} ${size * 0.32}-${size * 0.3}
            l${size * 0.02} ${size * 0.12}
            c-${size * 0.08} 0-${size * 0.14} ${size * 0.06}-${size * 0.14} ${size * 0.14}
            l${size * 0.1} ${size * 0.1}
            c${size * 0.1}-${size * 0.06} ${size * 0.2}-${size * 0.04} ${size * 0.28} ${size * 0.04}
            l-${size * 0.02} ${size * 0.12}
            c-${size * 0.16} ${size * 0.06}-${size * 0.34} 0-${size * 0.46}-${size * 0.12}
            -${size * 0.12}-${size * 0.12}-${size * 0.18}-${size * 0.3}-${size * 0.1}-${size * 0.46}z`}
          fill="none"
          stroke={foreground}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
      {kind === "email" ? (
        <g
          fill="none"
          stroke={foreground}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect
            x={size * 0.28}
            y={size * 0.34}
            width={size * 0.44}
            height={size * 0.32}
            rx={size * 0.04}
          />
          <path
            d={`M${size * 0.28} ${size * 0.4} L${size * 0.5} ${size * 0.54} L${size * 0.72} ${size * 0.4}`}
          />
        </g>
      ) : null}
      {kind === "website" ? (
        <g
          fill="none"
          stroke={foreground}
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx={size / 2} cy={size / 2} r={size * 0.22} />
          <path d={`M${size * 0.28} ${size / 2} H${size * 0.72}`} />
          <path
            d={`M${size / 2} ${size * 0.28}
              C${size * 0.4} ${size * 0.42} ${size * 0.4} ${size * 0.58} ${size / 2} ${size * 0.72}
              C${size * 0.6} ${size * 0.58} ${size * 0.6} ${size * 0.42} ${size / 2} ${size * 0.28}Z`}
          />
        </g>
      ) : null}
    </svg>
  );
}

export function CardFlipPreview({
  template,
  activeSide,
  customerName,
  occasionHeading = "",
  previewMessage,
  senderName,
  phone,
  emailAddress,
  website,
  organizationLogoUrl = null,
  organizationBrandLine = null,
  profileImageUrl = null,
}: CardFlipPreviewProps) {
  const frontMeta = metaFromDesignConfig(
    template.design_config,
    "front",
    template.slug
  );
  const backMeta = metaFromDesignConfig(
    template.design_config,
    "back",
    template.slug
  );

  const dear = dearLine(customerName);
  const hasFrontContent =
    Boolean(occasionHeading.trim()) ||
    Boolean(dear) ||
    Boolean(previewMessage.trim());
  const contactY = contactStackYs();
  const sepX = contactSeparatorX();
  const detailFont = printPx(SENDER_CONTACT_LAYOUT.detailFontSize);
  const nameFont = printPx(SENDER_CONTACT_LAYOUT.nameFontSize);
  const chrome = backMeta.backChrome;
  const iconBg = chrome?.iconBackground ?? backMeta.bodyColor;
  const iconFg = chrome?.iconForeground ?? "#FFFFFF";
  const dividerColor = chrome?.divider ?? backMeta.bodyColor;
  const qrColor = chrome?.qrDark ?? backMeta.bodyColor;
  const qrLight = chrome?.qrLight;
  const poweredByColor = chrome?.poweredBy ?? backMeta.bodyColor;
  const footerBackground = chrome?.footerBackground;
  const headshotBorder = chrome?.headshotBorder ?? "#FFFFFF";
  const textShadowColor = frontMeta.textShadowColor ?? "#0A080C";
  const frontTextShadow = frontMeta.textShadowColor
    ? `0 1px 3px ${textShadowColor}8C`
    : undefined;
  const overlayColor = frontMeta.textOverlayColor;
  const overlayOpacity = frontMeta.textOverlayOpacity ?? 0.5;

  return (
    <section className="space-y-3 lg:sticky lg:top-6">
      <div
        className="relative aspect-[3/2] w-full"
        style={{ perspective: "1400px" }}
      >
        <div
          className="relative h-full w-full transition-transform duration-700 ease-in-out"
          style={{
            transformStyle: "preserve-3d",
            transform:
              activeSide === "back" ? "rotateY(180deg)" : "rotateY(0deg)",
          }}
        >
          <div
            className="absolute inset-0 overflow-hidden rounded-3xl border border-[#C4EBF2] bg-white shadow-sm"
            style={{ backfaceVisibility: "hidden" }}
          >
            <div className="relative h-full w-full overflow-hidden bg-[#F0FAFC]">
              <img
                src={template.front_background_url}
                alt={`${template.name} front preview`}
                className="h-full w-full object-cover"
              />
              {overlayColor ? (
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-[52%]"
                  style={{
                    background: `linear-gradient(90deg, ${overlayColor}${Math.round(
                      overlayOpacity * 255
                    )
                      .toString(16)
                      .padStart(2, "0")} 0%, ${overlayColor}47 55%, transparent 100%)`,
                  }}
                />
              ) : null}
              {hasFrontContent ? (
                <div className="pointer-events-none absolute inset-y-0 left-0 flex w-[48%] flex-col justify-start px-5 pt-6">
                  {occasionHeading.trim() ? (
                    <p
                      className="text-sm font-extrabold leading-tight"
                      style={{
                        color: frontMeta.headingColor,
                        textShadow: frontTextShadow,
                      }}
                    >
                      {occasionHeading}
                    </p>
                  ) : null}
                  {dear ? (
                    <p
                      className={`${occasionHeading.trim() ? "mt-3" : ""} font-cursive text-sm font-bold italic`}
                      style={{
                        color: frontMeta.dearColor,
                        textShadow: frontTextShadow,
                      }}
                    >
                      {dear}
                    </p>
                  ) : null}
                  {previewMessage.trim() ? (
                    <>
                      <div
                        className="mt-3 h-0.5 w-6 rounded-full"
                        style={{ backgroundColor: frontMeta.accentColor }}
                      />
                      <p
                        className="mt-2.5 line-clamp-6 text-[10px] font-semibold leading-relaxed"
                        style={{
                          color: frontMeta.bodyColor,
                          textShadow: frontTextShadow,
                        }}
                      >
                        {previewMessage}
                      </p>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div
            className="absolute inset-0 overflow-hidden rounded-3xl border border-[#C4EBF2] bg-white shadow-sm"
            style={{
              backfaceVisibility: "hidden",
              transform: "rotateY(180deg)",
            }}
          >
            <div
              className="relative h-full w-full overflow-hidden bg-[#F8FCFD]"
              style={{ containerType: "size" }}
            >
              <img
                src={template.back_background_url}
                alt={`${template.name} back preview`}
                className="h-full w-full object-cover"
              />
              {overlayColor ? (
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-[52%]"
                  style={{
                    background: `linear-gradient(90deg, ${overlayColor}${Math.round(
                      (overlayOpacity + 0.05) * 255
                    )
                      .toString(16)
                      .padStart(2, "0")} 0%, ${overlayColor}4D 55%, transparent 100%)`,
                  }}
                />
              ) : null}
              <div className="pointer-events-none absolute inset-0">
                {organizationLogoUrl ? (
                  <img
                    src={organizationLogoUrl}
                    alt=""
                    className="absolute object-contain"
                    style={{
                      left: pctX(ORG_LOGO_LAYOUT.x),
                      top: pctY(ORG_LOGO_LAYOUT.y),
                      width: pctW(ORG_LOGO_LAYOUT.width),
                      height: pctH(ORG_LOGO_LAYOUT.height),
                    }}
                  />
                ) : null}
                {organizationBrandLine ? (
                  <p
                    className="absolute truncate font-extrabold leading-none"
                      style={{
                      left: pctX(ORG_BRAND_LINE_LAYOUT.x),
                      top: pctY(ORG_BRAND_LINE_LAYOUT.y),
                      width: pctW(ORG_BRAND_LINE_LAYOUT.width),
                      fontSize: printPx(ORG_BRAND_LINE_LAYOUT.fontSize),
                      color: backMeta.headingColor,
                    }}
                  >
                    {organizationBrandLine}
                  </p>
                ) : null}

                {profileImageUrl ? (
                  <img
                    src={profileImageUrl}
                    alt=""
                    className="absolute rounded-full object-cover shadow-sm"
                    style={{
                      left: pctX(HEADSHOT_LAYOUT.x),
                      top: pctY(HEADSHOT_LAYOUT.y),
                      width: pctW(HEADSHOT_LAYOUT.width),
                      height: pctH(HEADSHOT_LAYOUT.height),
                      border: `${printPx(HEADSHOT_LAYOUT.borderWidth)} solid ${headshotBorder}`,
                      boxSizing: "border-box",
                    }}
                  />
                ) : null}

                {profileImageUrl ? (
                  <div
                    className="absolute"
                    style={{
                      left: pctX(sepX),
                      top: pctY(
                        HEADSHOT_LAYOUT.y + CONTACT_SEPARATOR_LAYOUT.topInset
                      ),
                      width: pctW(CONTACT_SEPARATOR_LAYOUT.width),
                      height: pctH(
                        HEADSHOT_LAYOUT.height -
                          CONTACT_SEPARATOR_LAYOUT.topInset -
                          CONTACT_SEPARATOR_LAYOUT.bottomInset
                      ),
                      backgroundColor: dividerColor,
                      opacity: chrome?.divider ? 1 : 0.45,
                    }}
                  />
                ) : null}

                {senderName ? (
                  <p
                    className="absolute font-extrabold leading-tight"
                    style={{
                      left: pctX(
                        profileImageUrl
                          ? SENDER_CONTACT_LAYOUT.detailsX
                          : SENDER_CONTACT_LAYOUT.x
                      ),
                      top: pctY(contactY.sender_name),
                      width: pctW(SENDER_CONTACT_LAYOUT.textWidth),
                      fontSize: nameFont,
                      color: backMeta.headingColor,
                    }}
                  >
                    {senderName}
                  </p>
                ) : null}

                {(
                  [
                    ["phone", phone, contactY.phone],
                    ["email", emailAddress, contactY.email_address],
                    ["website", website, contactY.website],
                  ] as const
                ).map(([kind, value, y]) =>
                  value ? (
                    <div key={kind}>
                      {profileImageUrl ? (
                        <div
                          className="absolute"
                          style={{
                            left: pctX(SENDER_CONTACT_LAYOUT.iconX),
                            top: pctY(
                              y +
                                Math.round(
                                  (SENDER_CONTACT_LAYOUT.detailFontSize -
                                    SENDER_CONTACT_LAYOUT.iconSize) /
                                    2
                                )
                            ),
                            width: printPx(SENDER_CONTACT_LAYOUT.iconSize),
                            height: printPx(SENDER_CONTACT_LAYOUT.iconSize),
                          }}
                        >
                          <ContactIcon
                            kind={kind}
                            background={iconBg}
                            foreground={iconFg}
                            size={SENDER_CONTACT_LAYOUT.iconSize}
                          />
                        </div>
                      ) : null}
                      <p
                        className="absolute leading-none"
                        style={{
                          left: pctX(
                            profileImageUrl
                              ? SENDER_CONTACT_LAYOUT.detailsX
                              : SENDER_CONTACT_LAYOUT.x
                          ),
                          top: pctY(y),
                          width: pctW(SENDER_CONTACT_LAYOUT.textWidth),
                          fontSize: detailFont,
                          color: backMeta.bodyColor,
                        }}
                      >
                        {value}
                      </p>
                    </div>
                  ) : null
                )}

                <div
                  className="absolute grid place-items-center rounded-md border border-black/10"
                  aria-hidden
                  style={{
                    left: pctX(BACK_QR_LAYOUT.qrX),
                    top: pctY(BACK_QR_LAYOUT.qrY),
                    width: pctW(BACK_QR_LAYOUT.size),
                    height: pctH(BACK_QR_LAYOUT.size),
                    backgroundColor: qrLight ?? "rgba(255,255,255,0.9)",
                  }}
                >
                  <div
                    className="h-[70%] w-[70%]"
                    style={{
                      backgroundColor: qrColor,
                      WebkitMaskImage:
                        "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px),repeating-linear-gradient(0deg,#000 0 2px,transparent 2px 4px)",
                      maskImage:
                        "repeating-linear-gradient(90deg,#000 0 2px,transparent 2px 4px),repeating-linear-gradient(0deg,#000 0 2px,transparent 2px 4px)",
                      WebkitMaskSize: "4px 4px",
                      maskSize: "4px 4px",
                    }}
                  />
                </div>

                <div
                  className="absolute flex items-center justify-center gap-1 rounded-full border border-white/50 px-2 shadow-sm backdrop-blur-md"
                  style={{
                    left: pctX(POWERED_BY_LAYOUT.x),
                    top: pctY(POWERED_BY_LAYOUT.y),
                    width: pctW(POWERED_BY_LAYOUT.width),
                    height: pctH(POWERED_BY_LAYOUT.height),
                    color: poweredByInkColor(poweredByColor),
                    background: footerBackground
                      ? footerBackground
                      : "linear-gradient(180deg, rgba(255,255,255,0.88), rgba(244,248,251,0.84))",
                  }}
                >
                  <span
                    className="font-semibold tracking-wide"
                    style={{ fontSize: printPx(18) }}
                  >
                    Powered by
                  </span>
                  <img
                    src="/brand/everlia-logo.png"
                    alt=""
                    className="object-contain"
                    style={{
                      height: printPx(28),
                      width: printPx(28),
                    }}
                  />
                  <span
                    className="font-extrabold tracking-tight"
                    style={{ fontSize: printPx(18) }}
                  >
                    Everlia
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center gap-2">
        <span
          className={`h-1.5 rounded-full transition-all ${
            activeSide === "front" ? "w-6 bg-[#38B2D1]" : "w-1.5 bg-[#C4EBF2]"
          }`}
        />
        <span
          className={`h-1.5 rounded-full transition-all ${
            activeSide === "back" ? "w-6 bg-[#38B2D1]" : "w-1.5 bg-[#C4EBF2]"
          }`}
        />
      </div>
      <p className="text-center text-xs font-bold uppercase tracking-[0.14em] text-[#557393]">
        {activeSide === "front" ? "Front Preview" : "Back Preview"}
      </p>
      <p className="text-center text-xs leading-relaxed text-[#557393]">
        Preview uses this design&apos;s print colors. Final artwork with live QR
        and logo is generated when you save or a campaign mails.
      </p>
    </section>
  );
}
