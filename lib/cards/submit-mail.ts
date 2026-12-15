import { createAdminClient } from "@/lib/supabase/admin";
import { getMailProvider, resolveProviderId } from "@/lib/mail/factory";
import {
  resolvePostcardPdfUrl,
  snapshotMailPdfForSubmission,
} from "@/lib/artwork/export";
import {
  assertCampaignMailingModeAllowed,
  assertTestProviderEnvironment,
} from "@/lib/mail/mode-guard";
import { assertThanksIoFulfillmentEnabled } from "@/lib/mail/thanksio-activation";
import {
  MailAlreadySubmittedError,
  MailNeedsReviewError,
  classifyExistingMail,
  classifySubmissionFailure,
} from "@/lib/mail/submission-guard";
import {
  completeMailSubmission,
  failMailSubmission,
  reserveMailSubmission,
} from "@/lib/mail/submission-record";
import { fulfillThanksIoCard } from "@/lib/mail/submit-thanksio";
import { preparePostGridArtworkDelivery } from "@/lib/storage/artwork-delivery";
import { artworkFieldsForRequestPayload } from "@/lib/storage/artwork-payload";
import {
  CARD_ARTWORK_BUCKET,
  assertArtworkRefBelongsToCard,
  derivePdfPathFromFrontRef,
  parseArtworkRef,
} from "@/lib/storage/artwork-ref";
import type { CampaignMailingMode } from "@/lib/types/campaigns";
import type { GreetingCard, OrganizationBranding } from "@/lib/types/cards";

export type SubmitCardMailInput = {
  cardId: string;
  organizationId: string;
  campaignMailingMode?: CampaignMailingMode;
  sender?: {
    firstName?: string | null;
    lastName?: string | null;
    companyName?: string | null;
  };
  orgName?: string | null;
  testLabel?: boolean;
};

export type SubmitCardMailResult = {
  card: GreetingCard;
  mailTransactionId: string;
  provider: string;
  providerMailId: string;
  providerStatus: string;
  environment: string;
  simulated: boolean;
};

export async function submitCardMail(
  input: SubmitCardMailInput
): Promise<SubmitCardMailResult> {
  const admin = createAdminClient();
  const { data: card, error } = await admin
    .from("greeting_cards")
    .select(
      `
      *,
      customer:customers (*)
    `
    )
    .eq("id", input.cardId)
    .eq("organization_id", input.organizationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!card) throw new Error("Card not found");

  if (card.status !== "ready_to_send") {
    throw new Error("Generate artwork before sending this card");
  }
  if (!card.front_artwork_url || !card.back_artwork_url) {
    throw new Error("Card artwork is missing");
  }

  const customer = card.customer as {
    first_name: string;
    last_name: string;
    address_line1: string;
    address_line2: string | null;
    city: string;
    province_or_state: string;
    postal_or_zip: string;
    country_code: string;
  } | null;

  if (!customer) throw new Error("Customer is missing");

  const { data: branding } = await admin
    .from("organization_branding")
    .select("*")
    .eq("organization_id", input.organizationId)
    .maybeSingle();

  const brand = branding as OrganizationBranding | null;
  const orgName = input.orgName?.trim() || "Everlia";
  const fieldSender = (card.field_values as { sender_name?: string })
    ?.sender_name;
  const senderFirst =
    input.sender?.firstName ||
    fieldSender?.split(" ")[0] ||
    "Team";
  const senderLast =
    input.sender?.lastName ||
    fieldSender?.split(" ").slice(1).join(" ") ||
    orgName;

  const fromAddress = {
    firstName: senderFirst,
    lastName: senderLast || orgName,
    companyName:
      input.sender?.companyName || brand?.sender_display_name || orgName,
    addressLine1:
      brand?.return_address_line1 || customer.address_line1 || "1 Main St",
    addressLine2: brand?.return_address_line2 || undefined,
    city: brand?.return_city || customer.city || "New York",
    provinceOrState:
      brand?.return_province_or_state || customer.province_or_state || "NY",
    postalOrZip: brand?.return_postal_or_zip || customer.postal_or_zip || "10001",
    countryCode: brand?.return_country_code || "US",
  };

  const { provider, providerId, environment } = await getMailProvider();

  if (input.campaignMailingMode) {
    if (input.campaignMailingMode === "dry_run") {
      throw new Error("dry_run mode cannot submit campaign mailings");
    }
    if (provider.slug !== "thanksio") {
      assertCampaignMailingModeAllowed(input.campaignMailingMode);
    }
  }

  if (provider.slug === "thanksio") {
    assertThanksIoFulfillmentEnabled();
    assertArtworkMatchesProvider("thanksio", card.front_artwork_url);
  } else {
    assertArtworkMatchesProvider("postgrid", card.front_artwork_url);
    if (input.campaignMailingMode === "test") {
      assertTestProviderEnvironment(environment);
    }
  }

  const { data: existingRows, error: existingError } = await admin
    .from("mail_transactions")
    .select("id, provider_mail_id, provider_status_raw, provider:mail_providers(slug)")
    .eq("greeting_card_id", card.id);

  if (existingError) throw new Error(existingError.message);

  const prior = (existingRows ?? []).map((row) => {
    const providerRow = row.provider as { slug?: string } | { slug?: string }[] | null;
    const slug = Array.isArray(providerRow) ? providerRow[0]?.slug : providerRow?.slug;
    return {
      id: row.id as string,
      providerMailId: (row.provider_mail_id as string | null) ?? null,
      providerStatusRaw: (row.provider_status_raw as string | null) ?? null,
      providerSlug: slug ?? null,
    };
  });
  const decision = classifyExistingMail(prior);
  if (decision.action === "review") {
    throw new MailNeedsReviewError(decision.reason);
  }
  if (decision.action === "accepted") {
    const matched = prior.find((row) => row.providerMailId === decision.providerMailId);
    const { data: updated, error: updateError } = await admin
      .from("greeting_cards")
      .update({
        status: "submitted",
        sent_at: new Date().toISOString(),
      })
      .eq("id", card.id)
      .select("*")
      .single();
    if (updateError || !updated) {
      throw new MailAlreadySubmittedError(decision.providerMailId);
    }
    return {
      card: updated as GreetingCard,
      mailTransactionId: matched?.id ?? "",
      provider: decision.providerSlug ?? matched?.providerSlug ?? provider.slug,
      providerMailId: decision.providerMailId,
      providerStatus: matched?.providerStatusRaw ?? "submitted",
      environment,
      simulated: environment !== "live",
    };
  }

  let resolvedProviderId = providerId;
  if (!resolvedProviderId) {
    resolvedProviderId = await resolveProviderId(provider.slug);
  }
  if (!resolvedProviderId) {
    throw new Error("Mail provider is not configured in the database");
  }

  const pdfUrl = resolvePostcardPdfUrl(card.front_artwork_url);
  const simulated =
    input.campaignMailingMode === "test" || environment !== "live";
  const description = simulated
    ? `[TEST] Greeting card ${card.id}`
    : `Greeting card ${card.id}`;
  const metadata = {
    greeting_card_id: card.id,
    organization_id: input.organizationId,
    environment,
    campaign_mailing_mode: input.campaignMailingMode ?? "",
    simulated: simulated ? "true" : "false",
    test_label: simulated ? "true" : "false",
  };
  const to = {
    firstName: customer.first_name,
    lastName: customer.last_name,
    addressLine1: customer.address_line1,
    addressLine2: customer.address_line2 || undefined,
    city: customer.city,
    provinceOrState: customer.province_or_state,
    postalOrZip: customer.postal_or_zip,
    countryCode: customer.country_code || "US",
  };

  const transactionId = await reserveMailSubmission(admin, {
    cardId: card.id,
    providerId: resolvedProviderId,
    requestPayload: {
      provider: provider.slug,
      environment,
      simulated,
      campaign_id: card.campaign_id ?? null,
      campaign_mailing_id: card.campaign_mailing_id ?? null,
    },
  });

  const actor = {
    userId: card.created_by as string,
    organizationId: input.organizationId,
    isPlatformAdmin: false,
  };

  let sendResult;
  if (provider.slug === "thanksio") {
    const fulfilled = await fulfillThanksIoCard({
      transactionId,
      cardId: card.id,
      organizationId: input.organizationId,
      createdBy: card.created_by as string,
      provider,
      to,
      from: fromAddress,
      environment,
      simulated,
      metadata,
      description,
      pdfUrl,
    });
    sendResult = fulfilled.sendResult;
  } else {
    let requestSent = false;
    try {
      const frontRef = parseArtworkRef(card.front_artwork_url);
      if (!frontRef) {
        throw new Error("Card front artwork reference is invalid for PostGrid");
      }
      assertArtworkRefBelongsToCard(
        frontRef,
        input.organizationId,
        card.id
      );
      const currentPdfPath = derivePdfPathFromFrontRef(frontRef);
      if (!currentPdfPath) {
        throw new Error("Card PDF path could not be derived");
      }
      const downloaded = await admin.storage
        .from(CARD_ARTWORK_BUCKET)
        .download(currentPdfPath);
      if (downloaded.error || !downloaded.data) {
        throw new Error(
          downloaded.error?.message || "Card PDF could not be loaded for submission"
        );
      }
      const pdfBytes = Buffer.from(await downloaded.data.arrayBuffer());
      const snapshot = await snapshotMailPdfForSubmission({
        organizationId: input.organizationId,
        cardId: card.id,
        pdf: pdfBytes,
      });
      const delivery = await preparePostGridArtworkDelivery({
        admin,
        actor,
        organizationId: input.organizationId,
        cardId: card.id,
        frontArtworkReference: card.front_artwork_url,
        pdfObjectPath: snapshot.pdfPath,
        contentHash: snapshot.contentHash,
      });
      if (!delivery.urls.pdfUrl) {
        throw new Error("PostGrid PDF delivery URL was not prepared");
      }

      requestSent = true;
      sendResult = await provider.sendCard({
        pdfUrl: delivery.urls.pdfUrl,
        to,
        from: fromAddress,
        size: "6x4",
        description,
        metadata,
      });
      const artworkFields = artworkFieldsForRequestPayload({
        frontPath: delivery.objectPaths.frontPath,
        backPath: parseArtworkRef(card.back_artwork_url)?.path ?? null,
        pdfPath: delivery.objectPaths.pdfPath,
        contentHash: delivery.objectPaths.contentHash,
      });
      const saved = await completeMailSubmission(admin, transactionId, {
        providerMailId: sendResult.providerMailId,
        providerStatusRaw: simulated
          ? `test:${sendResult.providerStatus}`
          : sendResult.providerStatus,
        requestPayload: {
          provider: provider.slug,
          environment,
          simulated,
          ...artworkFields,
          delivery_mode: delivery.mode,
          campaign_id: card.campaign_id ?? null,
          campaign_mailing_id: card.campaign_mailing_id ?? null,
        },
        responsePayload: sendResult.raw,
      });
      if (!saved) {
        throw new MailNeedsReviewError(
          `PostGrid order ${sendResult.providerMailId} was accepted but could not be stored. Do not submit this card again.`
        );
      }
    } catch (error) {
      const acceptedId = sendResult?.providerMailId ?? null;
      const failure = classifySubmissionFailure(error, requestSent);
      const outcome = acceptedId ? "uncertain" : failure.outcome;
      const providerMailId = acceptedId ?? failure.providerMailId;
      try {
        await failMailSubmission(admin, transactionId, {
          outcome,
          providerMailId,
          responsePayload: sendResult?.raw,
        });
      } catch (persistError) {
        const recorded = providerMailId
          ? ` Provider order ${providerMailId} must be reconciled manually.`
          : "";
        throw new MailNeedsReviewError(
          `${persistError instanceof Error ? persistError.message : "Could not record the submission."}${recorded}`
        );
      }
      if (outcome === "uncertain") {
        throw new MailNeedsReviewError(
          error instanceof Error
            ? error.message
            : "Mail submission outcome is uncertain. Automatic retry is blocked."
        );
      }
      throw error;
    }
  }

  const { data: updated, error: updateError } = await admin
    .from("greeting_cards")
    .update({
      status: "submitted",
      sent_at: new Date().toISOString(),
    })
    .eq("id", card.id)
    .select("*")
    .single();

  if (updateError || !updated) {
    throw new Error(updateError?.message ?? "Failed to update card status");
  }

  return {
    card: updated as GreetingCard,
    mailTransactionId: transactionId,
    provider: provider.slug,
    providerMailId: sendResult.providerMailId,
    providerStatus: simulated
      ? `test:${sendResult.providerStatus}`
      : sendResult.providerStatus,
    environment,
    simulated,
  };
}

function assertArtworkMatchesProvider(
  providerSlug: "postgrid" | "thanksio",
  frontArtworkUrl: string | null
): void {
  const ref = parseArtworkRef(frontArtworkUrl);
  if (!ref) {
    throw new Error(
      "Card artwork reference is invalid. Regenerate artwork for the active mail provider."
    );
  }
  if (providerSlug === "thanksio") {
    if (ref.kind !== "thanksio_front" && ref.kind !== "thanksio_back") {
      throw new Error(
        "This card still has PostGrid/Everlia artwork. Regenerate artwork while Thanks.io is active."
      );
    }
    return;
  }
  if (ref.kind === "thanksio_front" || ref.kind === "thanksio_back") {
    throw new Error(
      "This card still has Thanks.io artwork. Regenerate artwork while PostGrid is active."
    );
  }
  if (!derivePdfPathFromFrontRef(ref)) {
    throw new Error(
      "PostGrid requires Everlia front artwork with a sibling PDF. Regenerate artwork while PostGrid is active."
    );
  }
}
