import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";
import { composePostcardArtwork } from "@/lib/artwork/compose";
import { getAppUrl } from "@/lib/app-url";
import type { DesignConfig, DesignField, GreetingCardFieldValues } from "@/lib/types/cards";
import {
  assertThanksIoQrDestination,
  planThanksIoBackLayout,
  type ThanksIoBackLayout,
} from "@/lib/mail/thanksio-back-layout";
import { placeTrimOnMirroredBackground } from "@/lib/mail/thanksio-artwork";
import { isEverliaBrandLogoUrl } from "@/lib/artwork/everlia-logo";

async function readAsset(url: string): Promise<Buffer> {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error("Failed to load card background");
    }
    return Buffer.from(await response.arrayBuffer());
  }
  const relative = url.replace(/^\//, "");
  return fs.readFile(path.join(process.cwd(), "public", relative));
}

async function trimPlate(url: string): Promise<Buffer> {
  const source = await readAsset(url);
  return sharp(source).resize(1800, 1200, { fit: "cover" }).png().toBuffer();
}

function fieldColor(fields: DesignField[], key: string, fallback: string): string {
  return fields.find((field) => field.key === key)?.color ?? fallback;
}

export async function renderThanksIoArtwork(options: {
  designConfig: DesignConfig;
  frontBackgroundUrl: string;
  backBackgroundUrl: string;
  fieldValues: GreetingCardFieldValues;
  qrToken: string;
  templateSlug?: string;
  productionArtwork?: boolean;
}): Promise<{
  frontPng: Buffer;
  backPng: Buffer;
  respondUrl: string;
  layout: ThanksIoBackLayout;
}> {
  const respondUrl = `${getAppUrl()}/respond/${options.qrToken}`;
  assertThanksIoQrDestination(
    options.qrToken,
    respondUrl,
    options.productionArtwork === true
  );

  const values = {
    ...options.fieldValues,
    scan_to_connect: "Scan to connect",
  };
  const logoUrl = values.company_logo?.trim() ?? "";
  const backFields = options.designConfig.back.fields;
  const layout = await planThanksIoBackLayout({
    organizationName: values.organization_line ?? "",
    agentName: values.sender_name ?? "",
    phone: values.phone,
    email: values.email_address,
    website: values.website,
    hasLogo: Boolean(logoUrl) && !isEverliaBrandLogoUrl(logoUrl),
    hasHeadshot: Boolean(values.profile_image?.trim()),
    colors: {
      organization: fieldColor(backFields, "organization_line", fieldColor(backFields, "sender_name", "#30251F")),
      agent: fieldColor(backFields, "sender_name", "#30251F"),
      detail: fieldColor(backFields, "phone", "#493B32"),
    },
  });

  const composed = await composePostcardArtwork({
    designConfig: options.designConfig,
    frontBackgroundUrl: options.frontBackgroundUrl,
    backBackgroundUrl: options.backBackgroundUrl,
    fieldValues: values,
    qrToken: options.qrToken,
    templateSlug: options.templateSlug,
    backFields: layout.fields,
    layout: layout.composeLayout,
  });

  const [frontPlate, backPlate] = await Promise.all([
    trimPlate(options.frontBackgroundUrl),
    trimPlate(options.backBackgroundUrl),
  ]);

  const [frontPng, backPng] = await Promise.all([
    placeTrimOnMirroredBackground({
      composedTrim: composed.frontPng,
      backgroundTrim: frontPlate,
    }),
    placeTrimOnMirroredBackground({
      composedTrim: composed.backPng,
      backgroundTrim: backPlate,
    }),
  ]);

  return { frontPng, backPng, respondUrl, layout };
}
