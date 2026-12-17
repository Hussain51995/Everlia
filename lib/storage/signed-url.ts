import type { SupabaseClient } from "@supabase/supabase-js";
import { CARD_ARTWORK_BUCKET } from "@/lib/storage/artwork-ref";

export type ArtworkAccessPurpose =
  | "dashboard_view"
  | "download"
  | "postgrid_fulfillment"
  | "thanksio_fulfillment";

export const ARTWORK_SIGNED_URL_TTL_SECONDS: Record<
  ArtworkAccessPurpose,
  number | null
> = {
  dashboard_view: 15 * 60,
  download: 5 * 60,
  postgrid_fulfillment: null,
  thanksio_fulfillment: null,
};

export class ArtworkSignedUrlError extends Error {
  readonly code:
    | "TTL_UNCONFIRMED"
    | "SIGN_FAILED"
    | "INVALID_EXPIRES"
    | "PRIVATE_STORAGE_DISABLED";

  constructor(
    code: ArtworkSignedUrlError["code"],
    message: string
  ) {
    super(message);
    this.name = "ArtworkSignedUrlError";
    this.code = code;
  }
}

export function isArtworkPrivateStorageEnabled(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.ARTWORK_PRIVATE_STORAGE_ENABLED === "true";
}

export function resolveSignedUrlTtlSeconds(
  purpose: ArtworkAccessPurpose,
  overrides?: Partial<Record<ArtworkAccessPurpose, number>>
): number {
  const configured = overrides?.[purpose] ?? ARTWORK_SIGNED_URL_TTL_SECONDS[purpose];
  if (configured == null || !Number.isFinite(configured) || configured <= 0) {
    throw new ArtworkSignedUrlError(
      "TTL_UNCONFIRMED",
      `Signed URL TTL for purpose "${purpose}" is not confirmed. Confirm provider retrieval requirements before enabling private artwork delivery.`
    );
  }
  return Math.floor(configured);
}

export function redactSignedUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.search) parsed.search = "?[redacted]";
    return parsed.toString();
  } catch {
    return "[redacted-url]";
  }
}

export async function createSignedObjectUrl(options: {
  admin: SupabaseClient;
  path: string;
  expiresInSeconds: number;
  bucket?: string;
}): Promise<{ signedUrl: string; expiresInSeconds: number; path: string }> {
  if (
    !Number.isFinite(options.expiresInSeconds) ||
    options.expiresInSeconds <= 0
  ) {
    throw new ArtworkSignedUrlError(
      "INVALID_EXPIRES",
      "Signed URL expiration must be a positive number of seconds"
    );
  }

  const bucket = options.bucket ?? CARD_ARTWORK_BUCKET;
  const { data, error } = await options.admin.storage
    .from(bucket)
    .createSignedUrl(options.path, options.expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new ArtworkSignedUrlError(
      "SIGN_FAILED",
      error?.message
        ? `Could not sign artwork object (${error.message.slice(0, 120)})`
        : "Could not sign artwork object"
    );
  }

  return {
    signedUrl: data.signedUrl,
    expiresInSeconds: options.expiresInSeconds,
    path: options.path,
  };
}
