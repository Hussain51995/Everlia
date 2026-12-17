import {
  parseArtworkRef,
  stripUrlAccessTokens,
} from "@/lib/storage/artwork-ref";
import { redactSignedUrl } from "@/lib/storage/signed-url";

export function artworkFieldsForRequestPayload(input: {
  frontUrl?: string | null;
  backUrl?: string | null;
  pdfUrl?: string | null;
  frontPath?: string | null;
  backPath?: string | null;
  pdfPath?: string | null;
  contentHash?: string | null;
}): Record<string, string | null> {
  const toPath = (value: string | null | undefined): string | null => {
    if (!value) return null;
    const ref = parseArtworkRef(value);
    if (ref) return ref.path;
    return stripUrlAccessTokens(value);
  };

  return {
    front_path: input.frontPath ?? toPath(input.frontUrl),
    back_path: input.backPath ?? toPath(input.backUrl),
    pdf_path: input.pdfPath ?? toPath(input.pdfUrl),
    content_hash: input.contentHash ?? null,
  };
}

export function redactArtworkUrlsInUnknown(value: unknown): unknown {
  if (typeof value === "string") {
    if (/^https?:\/\//i.test(value) && value.includes("?")) {
      return redactSignedUrl(value);
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(redactArtworkUrlsInUnknown);
  }
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      next[key] = redactArtworkUrlsInUnknown(nested);
    }
    return next;
  }
  return value;
}
