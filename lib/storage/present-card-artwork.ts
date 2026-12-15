import type { SupabaseClient } from "@supabase/supabase-js";
import {
  resolveArtworkAccessUrl,
  type ArtworkAccessActor,
} from "@/lib/storage/artwork-access";
import { isArtworkPrivateStorageEnabled } from "@/lib/storage/signed-url";
import { parseArtworkRef } from "@/lib/storage/artwork-ref";

export type PresentedCardArtwork = {
  frontUrl: string | null;
  backUrl: string | null;
  mode: "public" | "signed" | "passthrough";
  expiresInSeconds: number | null;
};

export async function presentCardArtworkUrls(options: {
  admin: SupabaseClient;
  actor: ArtworkAccessActor;
  organizationId: string;
  cardId: string;
  frontArtworkUrl: string | null;
  backArtworkUrl: string | null;
  purpose?: "dashboard_view" | "download";
  env?: Record<string, string | undefined>;
}): Promise<PresentedCardArtwork> {
  const env = options.env ?? process.env;
  const purpose = options.purpose ?? "dashboard_view";

  if (!isArtworkPrivateStorageEnabled(env)) {
    return {
      frontUrl: options.frontArtworkUrl,
      backUrl: options.backArtworkUrl,
      mode: "public",
      expiresInSeconds: null,
    };
  }

  const resolveOne = async (reference: string | null) => {
    if (!reference) return null;
    const ref = parseArtworkRef(reference);
    if (ref && (ref.organizationId !== options.organizationId || ref.cardId !== options.cardId)) {
      throw new Error("Artwork reference does not belong to this greeting card");
    }
    const resolved = await resolveArtworkAccessUrl({
      admin: options.admin,
      actor: options.actor,
      reference,
      purpose,
      env,
    });
    return resolved.url;
  };

  const [frontUrl, backUrl] = await Promise.all([
    resolveOne(options.frontArtworkUrl),
    resolveOne(options.backArtworkUrl),
  ]);

  return {
    frontUrl,
    backUrl,
    mode: "signed",
    expiresInSeconds: 15 * 60,
  };
}
