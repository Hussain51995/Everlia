import { describe, expect, it } from "vitest";
import {
  CARD_ARTWORK_BUCKET,
  CARD_ARTWORK_PRIVATE_BUCKET,
  parseArtworkRef,
  resolveArtworkWriteBucket,
} from "@/lib/storage/artwork-ref";

const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const card = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

describe("phase 5d3 private bucket dual-read scaffolding", () => {
  it("keeps writes on the public bucket by default", () => {
    expect(resolveArtworkWriteBucket({})).toBe(CARD_ARTWORK_BUCKET);
    expect(
      resolveArtworkWriteBucket({
        ARTWORK_PRIVATE_STORAGE_ENABLED: "true",
      })
    ).toBe(CARD_ARTWORK_BUCKET);
  });

  it("routes writes to the private bucket only when both flags are true", () => {
    expect(
      resolveArtworkWriteBucket({
        ARTWORK_PRIVATE_STORAGE_ENABLED: "true",
        ARTWORK_PRIVATE_BUCKET_WRITES_ENABLED: "true",
      })
    ).toBe(CARD_ARTWORK_PRIVATE_BUCKET);
  });

  it("dual-reads public and private artwork references", () => {
    const publicRef = parseArtworkRef(
      `https://example.supabase.co/storage/v1/object/public/card-artwork/${org}/${card}/front.png`
    );
    expect(publicRef?.bucket).toBe(CARD_ARTWORK_BUCKET);
    expect(publicRef?.path).toBe(`${org}/${card}/front.png`);

    const privatePath = parseArtworkRef(
      `${CARD_ARTWORK_PRIVATE_BUCKET}/${org}/${card}/thanksio/abcdef0123456789abcdef0123456789/front.png`
    );
    expect(privatePath?.bucket).toBe(CARD_ARTWORK_PRIVATE_BUCKET);
    expect(privatePath?.kind).toBe("thanksio_front");

    const signed = parseArtworkRef(
      `https://example.supabase.co/storage/v1/object/sign/card-artwork-private/${org}/${card}/back.png?token=secret`
    );
    expect(signed?.bucket).toBe(CARD_ARTWORK_PRIVATE_BUCKET);
    expect(signed?.path).toBe(`${org}/${card}/back.png`);
  });
});
