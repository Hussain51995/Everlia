import { describe, expect, it } from "vitest";
import {
  artworkFieldsForRequestPayload,
  redactArtworkUrlsInUnknown,
} from "@/lib/storage/artwork-payload";
import {
  artworkPairContentHash,
  assertArtworkRefBelongsToCard,
  mailPdfSnapshotObjectPath,
  parseArtworkRef,
  sha256Hex,
  thanksIoArtworkObjectPath,
} from "@/lib/storage/artwork-ref";
import { ARTWORK_SIGNED_URL_TTL_SECONDS } from "@/lib/storage/signed-url";

const ORG = "11111111-1111-1111-1111-111111111111";
const CARD = "22222222-2222-2222-2222-222222222222";

describe("Phase 5D.2 immutable artwork paths", () => {
  it("builds content-addressed Thanks.io and mail PDF paths", () => {
    const front = Buffer.from("front-bytes");
    const back = Buffer.from("back-bytes");
    const hash = artworkPairContentHash(front, back);
    expect(hash).toHaveLength(32);
    expect(artworkPairContentHash(front, back)).toBe(hash);
    expect(artworkPairContentHash(front, Buffer.from("other"))).not.toBe(hash);

    const frontPath = thanksIoArtworkObjectPath(ORG, CARD, "front", hash);
    const backPath = thanksIoArtworkObjectPath(ORG, CARD, "back", hash);
    expect(frontPath).toBe(`${ORG}/${CARD}/thanksio/${hash}/front.png`);
    expect(backPath).toBe(`${ORG}/${CARD}/thanksio/${hash}/back.png`);

    const parsed = parseArtworkRef(frontPath);
    expect(parsed?.kind).toBe("thanksio_front");
    expect(parsed?.contentHash).toBe(hash);
    expect(parsed?.organizationId).toBe(ORG);
    expect(parsed?.cardId).toBe(CARD);

    const pdfHash = sha256Hex(Buffer.from("%PDF")).slice(0, 32);
    const pdfPath = mailPdfSnapshotObjectPath(ORG, CARD, pdfHash);
    expect(parseArtworkRef(pdfPath)?.kind).toBe("mail_pdf");
  });

  it("still parses legacy mutable Thanks.io paths", () => {
    const legacy = `${ORG}/${CARD}/thanksio/front.png`;
    const parsed = parseArtworkRef(legacy);
    expect(parsed?.kind).toBe("thanksio_front");
    expect(parsed?.contentHash).toBeNull();
  });

  it("rejects path traversal and cross-card references", () => {
    expect(parseArtworkRef(`${ORG}/${CARD}/../other/front.png`)).toBeNull();
    const ref = parseArtworkRef(
      thanksIoArtworkObjectPath(ORG, CARD, "front", "a".repeat(32))
    )!;
    expect(() =>
      assertArtworkRefBelongsToCard(
        ref,
        ORG,
        "99999999-9999-9999-9999-999999999999"
      )
    ).toThrow(/does not belong/i);
  });

  it("persists stable paths without signed URL tokens", () => {
    const hash = "b".repeat(32);
    const fields = artworkFieldsForRequestPayload({
      frontPath: thanksIoArtworkObjectPath(ORG, CARD, "front", hash),
      backPath: thanksIoArtworkObjectPath(ORG, CARD, "back", hash),
      contentHash: hash,
      frontUrl: `https://example.supabase.co/storage/v1/object/sign/card-artwork/x?token=secret`,
    });
    expect(fields.front_path).toContain(`/thanksio/${hash}/front.png`);
    expect(fields.content_hash).toBe(hash);
    expect(JSON.stringify(fields)).not.toMatch(/token=secret/);

    const redacted = redactArtworkUrlsInUnknown({
      url: "https://example.com/obj?token=abc&Signature=xyz",
    }) as { url: string };
    expect(redacted.url).toContain("[redacted]");
    expect(redacted.url).not.toContain("abc");
  });

  it("keeps provider fulfillment TTLs unconfirmed", () => {
    expect(ARTWORK_SIGNED_URL_TTL_SECONDS.postgrid_fulfillment).toBeNull();
    expect(ARTWORK_SIGNED_URL_TTL_SECONDS.thanksio_fulfillment).toBeNull();
  });
});
