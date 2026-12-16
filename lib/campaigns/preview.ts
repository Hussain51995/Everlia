import {
  composePostcardArtwork,
  postcardPngsToPdf,
} from "@/lib/artwork/compose";
import type { DesignConfig, GreetingCardFieldValues } from "@/lib/types/cards";
import {
  personalizeCampaignCard,
  type CampaignPersonalizeCustomer,
  type CampaignPersonalizeMilestone,
  type CampaignPersonalizeSender,
} from "@/lib/campaigns/personalize";
import type {
  OccasionMessageDefinition,
  OccasionMessageOverride,
} from "@/lib/campaigns/messages";
import { getMailProvider } from "@/lib/mail/factory";
import { THANKS_POSTCARD_4X6 } from "@/lib/mail/thanksio-artwork";
import { renderThanksIoArtwork } from "@/lib/mail/thanksio-render";

export const CAMPAIGN_PREVIEW_QR_TOKEN = "campaign-preview";

export type CampaignArtworkPreviewInput = {
  designConfig: DesignConfig;
  frontBackgroundUrl: string;
  backBackgroundUrl: string;
  customer: CampaignPersonalizeCustomer;
  sender?: CampaignPersonalizeSender | null;
  occasionSlug?: string | null;
  occasionName?: string | null;
  messageTemplateOverride?: string | OccasionMessageOverride | null;
  orgMessageDefinition?: OccasionMessageDefinition | null;
  milestone?: CampaignPersonalizeMilestone | null;
  campaignName?: string | null;
  baseFieldValues?: GreetingCardFieldValues;
  includePdf?: boolean;
  fieldValues?: GreetingCardFieldValues;
  qrToken?: string;
  templateSlug?: string;
  /** Optional force for tests; otherwise uses the active mail provider. */
  providerSlug?: string;
};

export type CampaignArtworkPreviewResult = {
  fieldValues: GreetingCardFieldValues;
  greeting?: string;
  message?: string;
  footer?: string;
  frontPng: Buffer;
  backPng: Buffer;
  pdf?: Buffer;
  frontPngBase64: string;
  backPngBase64: string;
  pdfBase64?: string;
  qrToken: string;
  provider: string;
  width: number;
  height: number;
};

function toBase64(buf: Buffer): string {
  return buf.toString("base64");
}

export async function generateCampaignArtworkPreview(
  input: CampaignArtworkPreviewInput
): Promise<CampaignArtworkPreviewResult> {
  let fieldValues = input.fieldValues;
  let greeting: string | undefined;
  let message: string | undefined;
  let footer: string | undefined;

  if (!fieldValues) {
    const personalized = personalizeCampaignCard({
      designConfig: input.designConfig,
      occasionSlug: input.occasionSlug,
      occasionName: input.occasionName,
      messageTemplateOverride: input.messageTemplateOverride,
      orgMessageDefinition: input.orgMessageDefinition,
      customer: input.customer,
      sender: input.sender,
      milestone: input.milestone,
      campaignName: input.campaignName,
      baseFieldValues: input.baseFieldValues,
    });
    fieldValues = personalized.fieldValues;
    greeting = personalized.greeting;
    message = personalized.message;
    footer = personalized.footer;
  }

  const qrToken = input.qrToken?.trim() || CAMPAIGN_PREVIEW_QR_TOKEN;
  const { provider } = await getMailProvider(input.providerSlug);
  const providerSlug = provider.slug;

  let frontPng: Buffer;
  let backPng: Buffer;
  let width: number;
  let height: number;

  if (providerSlug === "thanksio") {
    // Sample preview is never production artwork (preview QR token / localhost OK).
    const artwork = await renderThanksIoArtwork({
      designConfig: input.designConfig,
      frontBackgroundUrl: input.frontBackgroundUrl,
      backBackgroundUrl: input.backBackgroundUrl,
      fieldValues,
      qrToken,
      templateSlug: input.templateSlug,
      productionArtwork: false,
    });
    frontPng = artwork.frontPng;
    backPng = artwork.backPng;
    width = THANKS_POSTCARD_4X6.widthPx;
    height = THANKS_POSTCARD_4X6.heightPx;
  } else {
    const composed = await composePostcardArtwork({
      designConfig: input.designConfig,
      frontBackgroundUrl: input.frontBackgroundUrl,
      backBackgroundUrl: input.backBackgroundUrl,
      fieldValues,
      qrToken,
      templateSlug: input.templateSlug,
    });
    frontPng = composed.frontPng;
    backPng = composed.backPng;
    width = input.designConfig?.width ?? 1800;
    height = input.designConfig?.height ?? 1200;
  }

  let pdf: Buffer | undefined;
  let pdfBase64: string | undefined;
  if (input.includePdf && providerSlug !== "thanksio") {
    pdf = await postcardPngsToPdf(frontPng, backPng);
    pdfBase64 = toBase64(pdf);
  }

  return {
    fieldValues,
    greeting,
    message,
    footer,
    frontPng,
    backPng,
    pdf,
    frontPngBase64: toBase64(frontPng),
    backPngBase64: toBase64(backPng),
    pdfBase64,
    qrToken,
    provider: providerSlug,
    width,
    height,
  };
}
