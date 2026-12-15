

import { createHash } from "crypto";

export const CARD_ARTWORK_BUCKET = "card-artwork" as const;
export const CARD_ARTWORK_PRIVATE_BUCKET = "card-artwork-private" as const;

export type ArtworkBucket =
  | typeof CARD_ARTWORK_BUCKET
  | typeof CARD_ARTWORK_PRIVATE_BUCKET;

export type ArtworkObjectKind =
  | "front"
  | "back"
  | "pdf"
  | "thanksio_front"
  | "thanksio_back"
  | "mail_pdf"
  | "preview"
  | "other";

export type ArtworkObjectRef = {
  bucket: ArtworkBucket;
  path: string;
  organizationId: string | null;
  cardId: string | null;
  contentHash: string | null;
  kind: ArtworkObjectKind;
};

const PUBLIC_OBJECT_MARKER = "/storage/v1/object/public/card-artwork/";
const PRIVATE_SIGNED_MARKER = "/storage/v1/object/sign/card-artwork-private/";
const PRIVATE_PUBLIC_MARKER = "/storage/v1/object/public/card-artwork-private/";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTENT_HASH_RE = /^[a-f0-9]{16,64}$/i;

export function resolveArtworkWriteBucket(
  env: Record<string, string | undefined> = process.env
): ArtworkBucket {
  if (
    env.ARTWORK_PRIVATE_STORAGE_ENABLED === "true" &&
    env.ARTWORK_PRIVATE_BUCKET_WRITES_ENABLED === "true"
  ) {
    return CARD_ARTWORK_PRIVATE_BUCKET;
  }
  return CARD_ARTWORK_BUCKET;
}

function stripQueryAndHash(value: string): string {
  const noHash = value.split("#")[0] ?? value;
  return (noHash.split("?")[0] ?? noHash).trim();
}

function looksLikeCardArtworkPath(path: string): boolean {
  if (path.includes("..") || path.includes("\\") || path.startsWith("/")) {
    return false;
  }
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "_phase5b") return parts.length >= 2;
  return (
    parts.length >= 3 &&
    UUID_RE.test(parts[0] ?? "") &&
    UUID_RE.test(parts[1] ?? "")
  );
}

function classifyPath(path: string): {
  organizationId: string | null;
  cardId: string | null;
  contentHash: string | null;
  kind: ArtworkObjectKind;
} {
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "_phase5b") {
    return {
      organizationId: null,
      cardId: null,
      contentHash: parts[1] && CONTENT_HASH_RE.test(parts[1]) ? parts[1] : null,
      kind: "preview",
    };
  }

  const organizationId = parts[0] ?? null;
  const cardId = parts[1] ?? null;

  if (
    parts.length >= 5 &&
    parts[2] === "thanksio" &&
    CONTENT_HASH_RE.test(parts[3] ?? "")
  ) {
    const file = parts[4] ?? "";
    return {
      organizationId,
      cardId,
      contentHash: parts[3] ?? null,
      kind: file.startsWith("back")
        ? "thanksio_back"
        : file.startsWith("front")
          ? "thanksio_front"
          : "other",
    };
  }

  if (parts.length >= 4 && parts[2] === "thanksio") {
    const file = parts[3] ?? "";
    return {
      organizationId,
      cardId,
      contentHash: null,
      kind: file.startsWith("back")
        ? "thanksio_back"
        : file.startsWith("front")
          ? "thanksio_front"
          : "other",
    };
  }

  if (
    parts.length >= 5 &&
    parts[2] === "mail" &&
    CONTENT_HASH_RE.test(parts[3] ?? "") &&
    parts[4] === "card.pdf"
  ) {
    return {
      organizationId,
      cardId,
      contentHash: parts[3] ?? null,
      kind: "mail_pdf",
    };
  }

  if (parts.length >= 3) {
    const file = parts[2] ?? "";
    return {
      organizationId,
      cardId,
      contentHash: null,
      kind:
        file === "front.png"
          ? "front"
          : file === "back.png"
            ? "back"
            : file === "card.pdf"
              ? "pdf"
              : "other",
    };
  }
  return {
    organizationId: null,
    cardId: null,
    contentHash: null,
    kind: "other",
  };
}

export function parseArtworkRef(
  value: string | null | undefined
): ArtworkObjectRef | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;

  let path = "";
  let bucket: ArtworkBucket = CARD_ARTWORK_BUCKET;
  const cleaned = stripQueryAndHash(raw);

  if (/^https?:\/\//i.test(cleaned)) {
    const privateSigned = cleaned.indexOf(PRIVATE_SIGNED_MARKER);
    const privatePublic = cleaned.indexOf(PRIVATE_PUBLIC_MARKER);
    const publicMarker = cleaned.indexOf(PUBLIC_OBJECT_MARKER);
    if (privateSigned >= 0) {
      bucket = CARD_ARTWORK_PRIVATE_BUCKET;
      path = decodeURIComponent(
        cleaned.slice(privateSigned + PRIVATE_SIGNED_MARKER.length)
      );
    } else if (privatePublic >= 0) {
      bucket = CARD_ARTWORK_PRIVATE_BUCKET;
      path = decodeURIComponent(
        cleaned.slice(privatePublic + PRIVATE_PUBLIC_MARKER.length)
      );
    } else if (publicMarker >= 0) {
      path = decodeURIComponent(
        cleaned.slice(publicMarker + PUBLIC_OBJECT_MARKER.length)
      );
    } else {
      return null;
    }
  } else {
    path = cleaned.replace(/^\/+/, "");
    if (path.startsWith(`${CARD_ARTWORK_PRIVATE_BUCKET}/`)) {
      bucket = CARD_ARTWORK_PRIVATE_BUCKET;
      path = path.slice(CARD_ARTWORK_PRIVATE_BUCKET.length + 1);
    } else if (path.startsWith(`${CARD_ARTWORK_BUCKET}/`)) {
      path = path.slice(CARD_ARTWORK_BUCKET.length + 1);
    }
  }

  path = path.replace(/^\/+/, "");
  if (!path || !looksLikeCardArtworkPath(path)) return null;

  const meta = classifyPath(path);
  return {
    bucket,
    path,
    organizationId: meta.organizationId,
    cardId: meta.cardId,
    contentHash: meta.contentHash,
    kind: meta.kind,
  };
}

export function assertArtworkRefBelongsToCard(
  ref: ArtworkObjectRef,
  organizationId: string,
  cardId: string
): void {
  if (
    ref.bucket !== CARD_ARTWORK_BUCKET &&
    ref.bucket !== CARD_ARTWORK_PRIVATE_BUCKET
  ) {
    throw new Error("Artwork reference bucket is not a known card-artwork bucket");
  }
  if (ref.path.includes("..")) {
    throw new Error("Artwork reference path traversal is not allowed");
  }
  if (ref.organizationId !== organizationId || ref.cardId !== cardId) {
    throw new Error("Artwork reference does not belong to this greeting card");
  }
}

export function cardArtworkObjectPath(
  organizationId: string,
  cardId: string,
  kind: "front" | "back" | "pdf"
): string {
  const file =
    kind === "front" ? "front.png" : kind === "back" ? "back.png" : "card.pdf";
  return `${organizationId}/${cardId}/${file}`;
}

export function thanksIoArtworkObjectPath(
  organizationId: string,
  cardId: string,
  kind: "front" | "back",
  contentHash?: string
): string {
  if (contentHash) {
    if (!CONTENT_HASH_RE.test(contentHash)) {
      throw new Error("Invalid Thanks.io artwork content hash");
    }
    return `${organizationId}/${cardId}/thanksio/${contentHash}/${kind}.png`;
  }
  return `${organizationId}/${cardId}/thanksio/${kind}.png`;
}

export function mailPdfSnapshotObjectPath(
  organizationId: string,
  cardId: string,
  contentHash: string
): string {
  if (!CONTENT_HASH_RE.test(contentHash)) {
    throw new Error("Invalid mail PDF content hash");
  }
  return `${organizationId}/${cardId}/mail/${contentHash}/card.pdf`;
}

export function sha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function artworkPairContentHash(
  frontPng: Buffer,
  backPng: Buffer
): string {
  return sha256Hex(
    Buffer.concat([
      Buffer.from(sha256Hex(frontPng), "utf8"),
      Buffer.from(sha256Hex(backPng), "utf8"),
    ])
  ).slice(0, 32);
}

export function derivePdfPathFromFrontRef(
  ref: ArtworkObjectRef
): string | null {
  if (ref.kind === "pdf" || ref.kind === "mail_pdf") return ref.path;
  if (ref.path.endsWith("/front.png")) {
    return ref.path.replace(/\/front\.png$/, "/card.pdf");
  }
  if (ref.kind === "front" && ref.organizationId && ref.cardId) {
    return cardArtworkObjectPath(ref.organizationId, ref.cardId, "pdf");
  }
  return null;
}

export function artworkRefForPersistence(ref: ArtworkObjectRef): string {
  return ref.path;
}

export function stripUrlAccessTokens(value: string): string {
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.search) parsed.search = "";
    if (parsed.hash) parsed.hash = "";
    return parsed.toString();
  } catch {
    return stripQueryAndHash(trimmed);
  }
}
