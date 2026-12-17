import { createAdminClient } from "@/lib/supabase/admin";
import { getAppUrl } from "@/lib/app-url";
import { publicObjectUrl } from "@/lib/storage/public-url";
import {
  CARD_ARTWORK_BUCKET,
  artworkPairContentHash,
  mailPdfSnapshotObjectPath,
  sha256Hex,
  thanksIoArtworkObjectPath,
} from "@/lib/storage/artwork-ref";

async function uploadImmutableObject(options: {
  path: string;
  body: Buffer;
  contentType: string;
  expectedSha256: string;
}): Promise<void> {
  const admin = createAdminClient();
  const existing = await admin.storage
    .from(CARD_ARTWORK_BUCKET)
    .download(options.path);
  if (existing.data) {
    const bytes = Buffer.from(await existing.data.arrayBuffer());
    if (sha256Hex(bytes) !== options.expectedSha256) {
      throw new Error(
        `Immutable artwork object exists with different bytes: ${options.path}`
      );
    }
    return;
  }
  const uploaded = await admin.storage
    .from(CARD_ARTWORK_BUCKET)
    .upload(options.path, options.body, {
      contentType: options.contentType,
      upsert: false,
    });
  if (uploaded.error && !/already exists|Duplicate/i.test(uploaded.error.message)) {
    throw new Error(uploaded.error.message || "Failed to upload artwork object");
  }
  if (uploaded.error) {
    const raced = await admin.storage
      .from(CARD_ARTWORK_BUCKET)
      .download(options.path);
    if (!raced.data) {
      throw new Error(uploaded.error.message || "Failed to upload artwork object");
    }
    const bytes = Buffer.from(await raced.data.arrayBuffer());
    if (sha256Hex(bytes) !== options.expectedSha256) {
      throw new Error(
        `Concurrent artwork upload conflict for ${options.path}`
      );
    }
  }
}

export async function uploadCardArtwork(options: {
  organizationId: string;
  cardId: string;
  frontPng: Buffer;
  backPng: Buffer;
  pdf?: Buffer;
}): Promise<{
  frontUrl: string;
  backUrl: string;
  pdfUrl?: string;
  frontPath: string;
  backPath: string;
  pdfPath?: string;
}> {
  const admin = createAdminClient();
  const prefix = `${options.organizationId}/${options.cardId}`;
  const frontPath = `${prefix}/front.png`;
  const backPath = `${prefix}/back.png`;

  const uploads: PromiseLike<unknown>[] = [
    admin.storage.from(CARD_ARTWORK_BUCKET).upload(frontPath, options.frontPng, {
      contentType: "image/png",
      upsert: true,
    }),
    admin.storage.from(CARD_ARTWORK_BUCKET).upload(backPath, options.backPng, {
      contentType: "image/png",
      upsert: true,
    }),
  ];

  let pdfPath: string | undefined;
  if (options.pdf) {
    pdfPath = `${prefix}/card.pdf`;
    uploads.push(
      admin.storage.from(CARD_ARTWORK_BUCKET).upload(pdfPath, options.pdf, {
        contentType: "application/pdf",
        upsert: true,
      })
    );
  }

  const results = await Promise.all(uploads);
  for (const result of results) {
    const error = (result as { error?: { message?: string } | null })?.error;
    if (error) {
      throw new Error(error.message || "Failed to upload card artwork");
    }
  }

  return {
    frontUrl: publicObjectUrl(CARD_ARTWORK_BUCKET, frontPath),
    backUrl: publicObjectUrl(CARD_ARTWORK_BUCKET, backPath),
    pdfUrl: pdfPath ? publicObjectUrl(CARD_ARTWORK_BUCKET, pdfPath) : undefined,
    frontPath,
    backPath,
    pdfPath,
  };
}

export async function uploadThanksIoArtwork(options: {
  organizationId: string;
  cardId: string;
  frontPng: Buffer;
  backPng: Buffer;
}): Promise<{
  frontUrl: string;
  backUrl: string;
  frontPath: string;
  backPath: string;
  contentHash: string;
}> {
  const contentHash = artworkPairContentHash(options.frontPng, options.backPng);
  const frontPath = thanksIoArtworkObjectPath(
    options.organizationId,
    options.cardId,
    "front",
    contentHash
  );
  const backPath = thanksIoArtworkObjectPath(
    options.organizationId,
    options.cardId,
    "back",
    contentHash
  );
  await uploadImmutableObject({
    path: frontPath,
    body: options.frontPng,
    contentType: "image/png",
    expectedSha256: sha256Hex(options.frontPng),
  });
  await uploadImmutableObject({
    path: backPath,
    body: options.backPng,
    contentType: "image/png",
    expectedSha256: sha256Hex(options.backPng),
  });
  return {
    frontUrl: publicObjectUrl(CARD_ARTWORK_BUCKET, frontPath),
    backUrl: publicObjectUrl(CARD_ARTWORK_BUCKET, backPath),
    frontPath,
    backPath,
    contentHash,
  };
}

export async function snapshotMailPdfForSubmission(options: {
  organizationId: string;
  cardId: string;
  pdf: Buffer;
}): Promise<{ pdfUrl: string; pdfPath: string; contentHash: string }> {
  const contentHash = sha256Hex(options.pdf).slice(0, 32);
  const pdfPath = mailPdfSnapshotObjectPath(
    options.organizationId,
    options.cardId,
    contentHash
  );
  await uploadImmutableObject({
    path: pdfPath,
    body: options.pdf,
    contentType: "application/pdf",
    expectedSha256: sha256Hex(options.pdf),
  });
  return {
    pdfUrl: publicObjectUrl(CARD_ARTWORK_BUCKET, pdfPath),
    pdfPath,
    contentHash,
  };
}

export function resolvePublicAssetUrl(url: string): string {
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  if (url.startsWith("/")) {
    return `${getAppUrl()}${url}`;
  }
  return `${getAppUrl()}/${url}`;
}

export function resolvePostcardPdfUrl(frontArtworkUrl: string): string {
  const publicFront = resolvePublicAssetUrl(frontArtworkUrl);
  if (publicFront.endsWith("/front.png")) {
    return publicFront.replace(/\/front\.png$/, "/card.pdf");
  }
  return publicFront.replace(/\/[^/?#]+(?=[?#]|$)/, "/card.pdf");
}
