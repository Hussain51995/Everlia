import type { SupabaseClient } from "@supabase/supabase-js";
import { publicObjectUrl } from "@/lib/storage/public-url";
import {
  CARD_ARTWORK_BUCKET,
  assertArtworkRefBelongsToCard,
  derivePdfPathFromFrontRef,
  parseArtworkRef,
  type ArtworkObjectRef,
} from "@/lib/storage/artwork-ref";
import {
  authorizeArtworkRef,
  type ArtworkAccessActor,
} from "@/lib/storage/artwork-access";
import {
  ArtworkSignedUrlError,
  createSignedObjectUrl,
  isArtworkPrivateStorageEnabled,
  resolveSignedUrlTtlSeconds,
  type ArtworkAccessPurpose,
} from "@/lib/storage/signed-url";

export type ProviderArtworkDelivery = {
  provider: "postgrid" | "thanksio";
  mode: "public" | "signed";
  urls: {
    pdfUrl?: string;
    frontUrl?: string;
    backUrl?: string;
  };
  objectPaths: {
    pdfPath?: string;
    frontPath?: string;
    backPath?: string;
    contentHash?: string;
  };
  expiresInSeconds: number | null;
};

async function signOrPublic(options: {
  admin: SupabaseClient;
  path: string;
  purpose: ArtworkAccessPurpose;
  env: Record<string, string | undefined>;
  ttlOverrides?: Partial<Record<ArtworkAccessPurpose, number>>;
}): Promise<{
  url: string;
  mode: "public" | "signed";
  expiresInSeconds: number | null;
}> {
  if (!isArtworkPrivateStorageEnabled(options.env)) {
    return {
      url: publicObjectUrl(CARD_ARTWORK_BUCKET, options.path),
      mode: "public",
      expiresInSeconds: null,
    };
  }
  const expiresInSeconds = resolveSignedUrlTtlSeconds(
    options.purpose,
    options.ttlOverrides
  );
  const signed = await createSignedObjectUrl({
    admin: options.admin,
    path: options.path,
    expiresInSeconds,
  });
  return {
    url: signed.signedUrl,
    mode: "signed",
    expiresInSeconds,
  };
}

async function assertOwned(
  admin: SupabaseClient,
  actor: ArtworkAccessActor,
  ref: ArtworkObjectRef
): Promise<void> {
  const decision = await authorizeArtworkRef({ admin, actor, ref });
  if (!decision.ok) {
    throw new ArtworkSignedUrlError(
      "SIGN_FAILED",
      `${decision.code}: ${decision.message}`
    );
  }
}

export async function preparePostGridArtworkDelivery(options: {
  admin: SupabaseClient;
  actor: ArtworkAccessActor;
  organizationId: string;
  cardId: string;
  frontArtworkReference: string;
  pdfObjectPath?: string;
  contentHash?: string;
  env?: Record<string, string | undefined>;
  ttlOverrides?: Partial<Record<ArtworkAccessPurpose, number>>;
}): Promise<ProviderArtworkDelivery> {
  const env = options.env ?? process.env;
  const frontRef = parseArtworkRef(options.frontArtworkReference);
  if (!frontRef) {
    throw new ArtworkSignedUrlError(
      "SIGN_FAILED",
      "UNSUPPORTED_REF: PostGrid PDF requires a card-artwork front reference"
    );
  }
  assertArtworkRefBelongsToCard(
    frontRef,
    options.organizationId,
    options.cardId
  );
  await assertOwned(options.admin, options.actor, frontRef);

  let pdfPath = options.pdfObjectPath ?? null;
  if (pdfPath) {
    const pdfRef = parseArtworkRef(pdfPath);
    if (!pdfRef) {
      throw new ArtworkSignedUrlError(
        "SIGN_FAILED",
        "UNSUPPORTED_REF: Invalid PostGrid PDF object path"
      );
    }
    assertArtworkRefBelongsToCard(
      pdfRef,
      options.organizationId,
      options.cardId
    );
    pdfPath = pdfRef.path;
  } else {
    pdfPath = derivePdfPathFromFrontRef(frontRef);
  }
  if (!pdfPath) {
    throw new ArtworkSignedUrlError(
      "SIGN_FAILED",
      "UNSUPPORTED_REF: Could not derive card.pdf path from front artwork"
    );
  }

  const delivered = await signOrPublic({
    admin: options.admin,
    path: pdfPath,
    purpose: "postgrid_fulfillment",
    env,
    ttlOverrides: options.ttlOverrides,
  });
  return {
    provider: "postgrid",
    mode: delivered.mode,
    urls: { pdfUrl: delivered.url },
    objectPaths: {
      pdfPath,
      frontPath: frontRef.path,
      contentHash: options.contentHash ?? parseArtworkRef(pdfPath)?.contentHash ?? undefined,
    },
    expiresInSeconds: delivered.expiresInSeconds,
  };
}

export async function prepareThanksIoArtworkDelivery(options: {
  admin: SupabaseClient;
  actor: ArtworkAccessActor;
  organizationId: string;
  cardId: string;
  frontPath: string;
  backPath: string;
  contentHash?: string;
  env?: Record<string, string | undefined>;
  ttlOverrides?: Partial<Record<ArtworkAccessPurpose, number>>;
}): Promise<ProviderArtworkDelivery> {
  const env = options.env ?? process.env;
  const frontRef = parseArtworkRef(options.frontPath);
  const backRef = parseArtworkRef(options.backPath);
  if (!frontRef || !backRef) {
    throw new ArtworkSignedUrlError(
      "SIGN_FAILED",
      "UNSUPPORTED_REF: Thanks.io artwork paths are invalid"
    );
  }
  assertArtworkRefBelongsToCard(
    frontRef,
    options.organizationId,
    options.cardId
  );
  assertArtworkRefBelongsToCard(backRef, options.organizationId, options.cardId);
  await assertOwned(options.admin, options.actor, frontRef);
  await assertOwned(options.admin, options.actor, backRef);

  const [front, back] = await Promise.all([
    signOrPublic({
      admin: options.admin,
      path: frontRef.path,
      purpose: "thanksio_fulfillment",
      env,
      ttlOverrides: options.ttlOverrides,
    }),
    signOrPublic({
      admin: options.admin,
      path: backRef.path,
      purpose: "thanksio_fulfillment",
      env,
      ttlOverrides: options.ttlOverrides,
    }),
  ]);

  return {
    provider: "thanksio",
    mode: front.mode,
    urls: { frontUrl: front.url, backUrl: back.url },
    objectPaths: {
      frontPath: frontRef.path,
      backPath: backRef.path,
      contentHash:
        options.contentHash ?? frontRef.contentHash ?? backRef.contentHash ?? undefined,
    },
    expiresInSeconds: front.expiresInSeconds,
  };
}
