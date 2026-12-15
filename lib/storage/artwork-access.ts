import type { SupabaseClient } from "@supabase/supabase-js";
import { publicObjectUrl } from "@/lib/storage/public-url";
import {
  CARD_ARTWORK_BUCKET,
  parseArtworkRef,
  type ArtworkObjectRef,
} from "@/lib/storage/artwork-ref";
import {
  ArtworkSignedUrlError,
  createSignedObjectUrl,
  isArtworkPrivateStorageEnabled,
  resolveSignedUrlTtlSeconds,
  type ArtworkAccessPurpose,
} from "@/lib/storage/signed-url";

export type ArtworkAccessActor = {
  userId: string;
  organizationId: string | null;
  isPlatformAdmin: boolean;
};

export type ArtworkAccessDecision =
  | { ok: true; ref: ArtworkObjectRef }
  | { ok: false; code: "NOT_FOUND" | "FORBIDDEN" | "UNSUPPORTED_REF"; message: string };

export type ResolvedArtworkUrl = {
  url: string;
  mode: "public" | "signed" | "passthrough";
  ref: ArtworkObjectRef | null;
  expiresInSeconds: number | null;
  purpose: ArtworkAccessPurpose;
};

export async function authorizeArtworkRef(options: {
  admin: SupabaseClient;
  actor: ArtworkAccessActor;
  ref: ArtworkObjectRef;
}): Promise<ArtworkAccessDecision> {
  const { admin, actor, ref } = options;

  if (ref.kind === "preview" || ref.path.startsWith("_phase5b/")) {
    if (!actor.isPlatformAdmin) {
      return {
        ok: false,
        code: "FORBIDDEN",
        message: "Platform admin access is required for synthetic preview artwork",
      };
    }
    return { ok: true, ref };
  }

  if (!ref.organizationId || !ref.cardId) {
    return {
      ok: false,
      code: "UNSUPPORTED_REF",
      message: "Artwork reference is missing organization or card ownership metadata",
    };
  }

  if (actor.isPlatformAdmin) {
    return { ok: true, ref };
  }

  if (!actor.organizationId || actor.organizationId !== ref.organizationId) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Artwork belongs to another organization",
    };
  }

  const { data: card, error } = await admin
    .from("greeting_cards")
    .select("id, organization_id, created_by")
    .eq("id", ref.cardId)
    .eq("organization_id", ref.organizationId)
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Could not verify artwork ownership",
    };
  }
  if (!card) {
    return { ok: false, code: "NOT_FOUND", message: "Greeting card not found" };
  }
  if (card.created_by !== actor.userId) {
    return {
      ok: false,
      code: "FORBIDDEN",
      message: "Artwork belongs to another user in the organization",
    };
  }

  return { ok: true, ref };
}

export async function resolveArtworkAccessUrl(options: {
  admin: SupabaseClient;
  actor: ArtworkAccessActor;
  reference: string;
  purpose: ArtworkAccessPurpose;
  env?: Record<string, string | undefined>;
  ttlOverrides?: Partial<Record<ArtworkAccessPurpose, number>>;
}): Promise<ResolvedArtworkUrl> {
  const env = options.env ?? process.env;
  const ref = parseArtworkRef(options.reference);

  if (!ref) {
    return {
      url: options.reference,
      mode: "passthrough",
      ref: null,
      expiresInSeconds: null,
      purpose: options.purpose,
    };
  }

  const decision = await authorizeArtworkRef({
    admin: options.admin,
    actor: options.actor,
    ref,
  });
  if (!decision.ok) {
    throw new ArtworkSignedUrlError(
      "SIGN_FAILED",
      `${decision.code}: ${decision.message}`
    );
  }

  if (!isArtworkPrivateStorageEnabled(env)) {
    return {
      url: publicObjectUrl(CARD_ARTWORK_BUCKET, ref.path),
      mode: "public",
      ref,
      expiresInSeconds: null,
      purpose: options.purpose,
    };
  }

  const expiresInSeconds = resolveSignedUrlTtlSeconds(
    options.purpose,
    options.ttlOverrides
  );
  const signed = await createSignedObjectUrl({
    admin: options.admin,
    path: ref.path,
    expiresInSeconds,
  });

  return {
    url: signed.signedUrl,
    mode: "signed",
    ref,
    expiresInSeconds,
    purpose: options.purpose,
  };
}
