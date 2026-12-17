import { createAdminClient } from "@/lib/supabase/admin";
import { uploadThanksIoArtwork } from "@/lib/artwork/export";
import type { MailProviderService } from "@/lib/mail/interface";
import {
  MailNeedsReviewError,
  classifySubmissionFailure,
} from "@/lib/mail/submission-guard";
import {
  completeMailSubmission,
  failMailSubmission,
} from "@/lib/mail/submission-record";
import { renderThanksIoArtwork } from "@/lib/mail/thanksio-render";
import {
  THANKS_IO_CANONICAL_MESSAGE_MODE,
  readAuthorizationTotalCents,
} from "@/lib/mail/thanksio-request";
import { artworkFieldsForRequestPayload } from "@/lib/storage/artwork-payload";
import { prepareThanksIoArtworkDelivery } from "@/lib/storage/artwork-delivery";
import { parseArtworkRef } from "@/lib/storage/artwork-ref";
import type { MailAddress, SendCardResult } from "@/lib/mail/types";
import type { DesignConfig, GreetingCardFieldValues } from "@/lib/types/cards";

export async function fulfillThanksIoCard(options: {
  transactionId: string;
  cardId: string;
  organizationId: string;
  createdBy: string;
  provider: MailProviderService;
  to: MailAddress;
  from: MailAddress;
  environment: string;
  simulated: boolean;
  metadata: Record<string, string>;
  description: string;
  pdfUrl: string;
}): Promise<{ transactionId: string; sendResult: SendCardResult }> {
  const admin = createAdminClient();
  const transactionId = options.transactionId;
  let requestSent = false;
  let sendResult: SendCardResult | undefined;

  try {
    const prepared = await prepareThanksIoSubmission(options);
    requestSent = true;
    sendResult = await options.provider.sendCard({
      pdfUrl: options.pdfUrl,
      frontImageUrl: prepared.delivery.urls.frontUrl,
      backImageUrl: prepared.delivery.urls.backUrl,
      message: prepared.message,
      to: options.to,
      from: options.from,
      description: options.description,
      metadata: options.metadata,
    });

    const artworkFields = artworkFieldsForRequestPayload({
      frontPath: prepared.delivery.objectPaths.frontPath,
      backPath: prepared.delivery.objectPaths.backPath,
      contentHash: prepared.delivery.objectPaths.contentHash,
    });

    const authorizationTotalCents = readAuthorizationTotalCents(sendResult.raw);

    const saved = await completeMailSubmission(admin, transactionId, {
      providerMailId: sendResult.providerMailId,
      providerStatusRaw: sendResult.providerStatus,
      requestPayload: {
        provider: "thanksio",
        environment: options.environment,
        simulated: options.simulated,
        ...artworkFields,
        delivery_mode: prepared.delivery.mode,
        message: prepared.message,
        messageMode: prepared.messageMode,
        limitations: prepared.limitations,
        authorization_total_cents: authorizationTotalCents,
        cost_semantics: "authorization_not_settled",
        artwork_source: prepared.artworkSource,
      },
      responsePayload: sendResult.raw,
    });
    if (!saved) {
      throw new MailNeedsReviewError(
        `Thanks.io order ${sendResult.providerMailId} was accepted but could not be stored. Do not submit this card again.`
      );
    }

    return { transactionId, sendResult };
  } catch (error) {
    const acceptedId =
      sendResult?.providerMailId ??
      (typeof (error as { providerMailId?: unknown })?.providerMailId === "string"
        ? (error as { providerMailId: string }).providerMailId
        : null);
    const failure = classifySubmissionFailure(error, requestSent);
    const outcome = acceptedId ? "uncertain" : failure.outcome;
    try {
      await failMailSubmission(admin, transactionId, {
        outcome,
        providerMailId: acceptedId,
        responsePayload: sendResult?.raw,
      });
    } catch (persistError) {
      const recorded = acceptedId
        ? ` Provider order ${acceptedId} must be reconciled manually.`
        : "";
      throw new MailNeedsReviewError(
        `${persistError instanceof Error ? persistError.message : "Could not record the submission."}${recorded}`
      );
    }
    if (outcome === "uncertain") {
      if (error instanceof MailNeedsReviewError) throw error;
      throw new MailNeedsReviewError(
        error instanceof Error
          ? error.message
          : "Thanks.io submission outcome is uncertain. Automatic retry is blocked."
      );
    }
    throw error;
  }
}

async function prepareThanksIoSubmission(options: {
  cardId: string;
  organizationId: string;
  createdBy: string;
  from: MailAddress;
}): Promise<{
  delivery: Awaited<ReturnType<typeof prepareThanksIoArtworkDelivery>>;
  message: string;
  messageMode: typeof THANKS_IO_CANONICAL_MESSAGE_MODE;
  limitations: string[];
  artworkSource: "stored" | "rendered";
}> {
  const admin = createAdminClient();
  const { data: card, error } = await admin
    .from("greeting_cards")
    .select(
      `
      id,
      created_by,
      field_values,
      front_artwork_url,
      back_artwork_url,
      template:card_templates (
        slug,
        design_config,
        front_background_url,
        back_background_url
      )
    `
    )
    .eq("id", options.cardId)
    .eq("organization_id", options.organizationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!card) throw new Error("Card not found");

  const actor = {
    userId: options.createdBy || (card.created_by as string),
    organizationId: options.organizationId,
    isPlatformAdmin: false,
  };

  const frontRef = parseArtworkRef(card.front_artwork_url as string | null);
  const backRef = parseArtworkRef(card.back_artwork_url as string | null);
  const storedThanksIo =
    frontRef?.kind === "thanksio_front" &&
    backRef?.kind === "thanksio_back" &&
    frontRef.path &&
    backRef.path;

  if (storedThanksIo && frontRef && backRef) {
    const delivery = await prepareThanksIoArtworkDelivery({
      admin,
      actor,
      organizationId: options.organizationId,
      cardId: options.cardId,
      frontPath: frontRef.path,
      backPath: backRef.path,
      contentHash: frontRef.contentHash ?? backRef.contentHash ?? undefined,
    });
    return {
      delivery,
      message: "",
      messageMode: THANKS_IO_CANONICAL_MESSAGE_MODE,
      limitations: [],
      artworkSource: "stored",
    };
  }

  const template = card.template as
    | {
        slug?: string;
        design_config: DesignConfig;
        front_background_url: string;
        back_background_url: string;
      }
    | {
        slug?: string;
        design_config: DesignConfig;
        front_background_url: string;
        back_background_url: string;
      }[]
    | null;
  const templateRow = Array.isArray(template) ? template[0] : template;
  if (!templateRow?.design_config) throw new Error("Card template is missing");

  const { data: tokenRow, error: tokenError } = await admin
    .from("qr_tokens")
    .select("token")
    .eq("greeting_card_id", options.cardId)
    .maybeSingle();
  if (tokenError) throw new Error(tokenError.message);
  if (!tokenRow?.token) throw new Error("Card QR token is missing");

  const fieldValues = (card.field_values ?? {}) as GreetingCardFieldValues;
  const senderName =
    fieldValues.sender_name?.trim() ||
    [options.from.firstName, options.from.lastName].filter(Boolean).join(" ");
  const artwork = await renderThanksIoArtwork({
    designConfig: templateRow.design_config,
    frontBackgroundUrl: templateRow.front_background_url,
    backBackgroundUrl: templateRow.back_background_url,
    fieldValues: { ...fieldValues, sender_name: senderName },
    qrToken: tokenRow.token,
    templateSlug: templateRow.slug,
    productionArtwork:
      process.env.NODE_ENV === "production" ||
      process.env.VERCEL_ENV === "production",
  });
  const uploaded = await uploadThanksIoArtwork({
    organizationId: options.organizationId,
    cardId: options.cardId,
    frontPng: artwork.frontPng,
    backPng: artwork.backPng,
  });

  const delivery = await prepareThanksIoArtworkDelivery({
    admin,
    actor,
    organizationId: options.organizationId,
    cardId: options.cardId,
    frontPath: uploaded.frontPath,
    backPath: uploaded.backPath,
    contentHash: uploaded.contentHash,
  });

  return {
    delivery,
    message: "",
    messageMode: THANKS_IO_CANONICAL_MESSAGE_MODE,
    limitations: artwork.layout.limitations,
    artworkSource: "rendered",
  };
}
