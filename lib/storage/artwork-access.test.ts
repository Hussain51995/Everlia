import { describe, expect, it, vi } from "vitest";
import {
  authorizeArtworkRef,
  resolveArtworkAccessUrl,
} from "@/lib/storage/artwork-access";
import {
  preparePostGridArtworkDelivery,
  prepareThanksIoArtworkDelivery,
} from "@/lib/storage/artwork-delivery";
import {
  CARD_ARTWORK_BUCKET,
  artworkRefForPersistence,
  cardArtworkObjectPath,
  derivePdfPathFromFrontRef,
  parseArtworkRef,
  thanksIoArtworkObjectPath,
} from "@/lib/storage/artwork-ref";
import {
  ARTWORK_SIGNED_URL_TTL_SECONDS,
  ArtworkSignedUrlError,
  createSignedObjectUrl,
  isArtworkPrivateStorageEnabled,
  redactSignedUrl,
  resolveSignedUrlTtlSeconds,
} from "@/lib/storage/signed-url";

const ORG = "11111111-1111-1111-1111-111111111111";
const CARD = "22222222-2222-2222-2222-222222222222";
const USER = "33333333-3333-3333-3333-333333333333";
const OTHER_USER = "44444444-4444-4444-4444-444444444444";

function fakeAdmin(options?: {
  card?: { id: string; organization_id: string; created_by: string } | null;
  signedUrl?: string;
  signError?: { message: string } | null;
}) {
  const card = options?.card;
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data: card === undefined
                ? {
                    id: CARD,
                    organization_id: ORG,
                    created_by: USER,
                  }
                : card,
              error: null,
            })),
          })),
        })),
      })),
    })),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi.fn(async () => ({
          data: options?.signError
            ? null
            : { signedUrl: options?.signedUrl ?? "https://signed.example/obj?token=secret" },
          error: options?.signError ?? null,
        })),
      })),
    },
  } as never;
}

describe("artwork references", () => {
  it("parses public URLs and bare paths without requiring a schema change", () => {
    const path = cardArtworkObjectPath(ORG, CARD, "front");
    const publicUrl = `https://example.supabase.co/storage/v1/object/public/card-artwork/${path}`;
    const fromUrl = parseArtworkRef(publicUrl);
    const fromPath = parseArtworkRef(path);
    expect(fromUrl).toEqual(fromPath);
    expect(fromUrl?.organizationId).toBe(ORG);
    expect(fromUrl?.cardId).toBe(CARD);
    expect(fromUrl?.kind).toBe("front");
    expect(artworkRefForPersistence(fromUrl!)).toBe(path);
    expect(derivePdfPathFromFrontRef(fromUrl!)).toBe(
      cardArtworkObjectPath(ORG, CARD, "pdf")
    );
    expect(thanksIoArtworkObjectPath(ORG, CARD, "back")).toBe(
      `${ORG}/${CARD}/thanksio/back.png`
    );
    expect(parseArtworkRef("/templates/design-1/front.png")).toBeNull();
  });

  it("classifies preview and thanksio paths", () => {
    expect(parseArtworkRef("_phase5b/abc/front.png")?.kind).toBe("preview");
    expect(parseArtworkRef(`${ORG}/${CARD}/thanksio/front.png`)?.kind).toBe(
      "thanksio_front"
    );
  });
});

describe("signed URL policy", () => {
  it("keeps private storage disabled by default", () => {
    expect(isArtworkPrivateStorageEnabled({})).toBe(false);
    expect(isArtworkPrivateStorageEnabled({ ARTWORK_PRIVATE_STORAGE_ENABLED: "true" })).toBe(
      true
    );
  });

  it("does not invent production provider TTLs", () => {
    expect(ARTWORK_SIGNED_URL_TTL_SECONDS.postgrid_fulfillment).toBeNull();
    expect(ARTWORK_SIGNED_URL_TTL_SECONDS.thanksio_fulfillment).toBeNull();
    expect(() => resolveSignedUrlTtlSeconds("postgrid_fulfillment")).toThrow(
      /not confirmed/i
    );
    expect(resolveSignedUrlTtlSeconds("dashboard_view")).toBe(15 * 60);
  });

  it("redacts signed URL tokens from loggable strings", () => {
    expect(
      redactSignedUrl("https://example.com/obj?token=abc&Signature=xyz")
    ).toBe("https://example.com/obj?[redacted]");
  });

  it("creates signed URLs through the storage client without leaking tokens in errors", async () => {
    const admin = fakeAdmin({
      signedUrl: "https://signed.example/x?token=super-secret",
    });
    const result = await createSignedObjectUrl({
      admin,
      path: cardArtworkObjectPath(ORG, CARD, "front"),
      expiresInSeconds: 60,
    });
    expect(result.signedUrl).toContain("token=super-secret");
    expect(redactSignedUrl(result.signedUrl)).not.toContain("super-secret");

    await expect(
      createSignedObjectUrl({
        admin: fakeAdmin({ signError: { message: "boom token=leak" } }),
        path: "x.png",
        expiresInSeconds: 60,
      })
    ).rejects.toBeInstanceOf(ArtworkSignedUrlError);
  });
});

describe("authorization", () => {
  it("allows the owning user and platform admin; denies cross-user and cross-org", async () => {
    const ref = parseArtworkRef(cardArtworkObjectPath(ORG, CARD, "front"))!;
    const admin = fakeAdmin();

    await expect(
      authorizeArtworkRef({
        admin,
        actor: { userId: USER, organizationId: ORG, isPlatformAdmin: false },
        ref,
      })
    ).resolves.toEqual({ ok: true, ref });

    await expect(
      authorizeArtworkRef({
        admin,
        actor: {
          userId: OTHER_USER,
          organizationId: ORG,
          isPlatformAdmin: false,
        },
        ref,
      })
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    await expect(
      authorizeArtworkRef({
        admin,
        actor: {
          userId: USER,
          organizationId: "99999999-9999-9999-9999-999999999999",
          isPlatformAdmin: false,
        },
        ref,
      })
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });

    await expect(
      authorizeArtworkRef({
        admin,
        actor: { userId: OTHER_USER, organizationId: null, isPlatformAdmin: true },
        ref,
      })
    ).resolves.toEqual({ ok: true, ref });
  });

  it("restricts synthetic preview artwork to platform admins", async () => {
    const ref = parseArtworkRef("_phase5b/hash/front.png")!;
    const admin = fakeAdmin();
    await expect(
      authorizeArtworkRef({
        admin,
        actor: { userId: USER, organizationId: ORG, isPlatformAdmin: false },
        ref,
      })
    ).resolves.toMatchObject({ ok: false, code: "FORBIDDEN" });
    await expect(
      authorizeArtworkRef({
        admin,
        actor: { userId: USER, organizationId: null, isPlatformAdmin: true },
        ref,
      })
    ).resolves.toEqual({ ok: true, ref });
  });
});

describe("resolve and provider delivery (flag off / on)", () => {
  it("returns public URLs while private storage is inactive", async () => {
    const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    try {
      const path = cardArtworkObjectPath(ORG, CARD, "front");
      const admin = fakeAdmin();
      const resolved = await resolveArtworkAccessUrl({
        admin,
        actor: { userId: USER, organizationId: ORG, isPlatformAdmin: false },
        reference: path,
        purpose: "dashboard_view",
        env: { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" },
      });
      expect(resolved.mode).toBe("public");
      expect(resolved.url).toContain(
        `/object/public/${CARD_ARTWORK_BUCKET}/${path}`
      );
      expect(resolved.expiresInSeconds).toBeNull();
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previous;
    }
  });

  it("issues signed dashboard URLs when private storage is enabled", async () => {
    const path = cardArtworkObjectPath(ORG, CARD, "front");
    const admin = fakeAdmin({
      signedUrl: "https://signed.example/front.png?token=abc",
    });
    const resolved = await resolveArtworkAccessUrl({
      admin,
      actor: { userId: USER, organizationId: ORG, isPlatformAdmin: false },
      reference: `https://example.supabase.co/storage/v1/object/public/card-artwork/${path}`,
      purpose: "dashboard_view",
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        ARTWORK_PRIVATE_STORAGE_ENABLED: "true",
      },
    });
    expect(resolved.mode).toBe("signed");
    expect(resolved.expiresInSeconds).toBe(15 * 60);
    expect(resolved.url).toContain("token=abc");
  });

  it("blocks provider signed delivery until TTL confirmation", async () => {
    const admin = fakeAdmin();
    const actor = {
      userId: USER,
      organizationId: ORG,
      isPlatformAdmin: false,
    };
    const hash = "c".repeat(32);
    await expect(
      preparePostGridArtworkDelivery({
        admin,
        actor,
        organizationId: ORG,
        cardId: CARD,
        frontArtworkReference: cardArtworkObjectPath(ORG, CARD, "front"),
        env: {
          NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
          ARTWORK_PRIVATE_STORAGE_ENABLED: "true",
        },
      })
    ).rejects.toThrow(/not confirmed/i);

    await expect(
      prepareThanksIoArtworkDelivery({
        admin,
        actor,
        organizationId: ORG,
        cardId: CARD,
        frontPath: thanksIoArtworkObjectPath(ORG, CARD, "front", hash),
        backPath: thanksIoArtworkObjectPath(ORG, CARD, "back", hash),
        contentHash: hash,
        env: {
          NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
          ARTWORK_PRIVATE_STORAGE_ENABLED: "true",
        },
      })
    ).rejects.toThrow(/not confirmed/i);
  });

  it("prepares public provider URLs when the cutover flag is off", async () => {
    const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    try {
      const admin = fakeAdmin();
      const actor = {
        userId: USER,
        organizationId: ORG,
        isPlatformAdmin: false,
      };
      const env = { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" };
      const hash = "d".repeat(32);
      const postgrid = await preparePostGridArtworkDelivery({
        admin,
        actor,
        organizationId: ORG,
        cardId: CARD,
        frontArtworkReference: cardArtworkObjectPath(ORG, CARD, "front"),
        env,
      });
      expect(postgrid.mode).toBe("public");
      expect(postgrid.urls.pdfUrl).toContain("/card.pdf");
      expect(postgrid.objectPaths.pdfPath).toBe(
        cardArtworkObjectPath(ORG, CARD, "pdf")
      );

      const thanks = await prepareThanksIoArtworkDelivery({
        admin,
        actor,
        organizationId: ORG,
        cardId: CARD,
        frontPath: thanksIoArtworkObjectPath(ORG, CARD, "front", hash),
        backPath: thanksIoArtworkObjectPath(ORG, CARD, "back", hash),
        contentHash: hash,
        env,
      });
      expect(thanks.mode).toBe("public");
      expect(thanks.urls.frontUrl).toContain(`/thanksio/${hash}/front.png`);
      expect(thanks.objectPaths.backPath).toBe(
        thanksIoArtworkObjectPath(ORG, CARD, "back", hash)
      );
    } finally {
      if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = previous;
    }
  });

  it("allows test-only TTL overrides for provider delivery without enabling production defaults", async () => {
    const admin = fakeAdmin({
      signedUrl: "https://signed.example/provider.png?token=p",
    });
    const hash = "e".repeat(32);
    const thanks = await prepareThanksIoArtworkDelivery({
      admin,
      actor: { userId: USER, organizationId: ORG, isPlatformAdmin: false },
      organizationId: ORG,
      cardId: CARD,
      frontPath: thanksIoArtworkObjectPath(ORG, CARD, "front", hash),
      backPath: thanksIoArtworkObjectPath(ORG, CARD, "back", hash),
      contentHash: hash,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        ARTWORK_PRIVATE_STORAGE_ENABLED: "true",
      },
      ttlOverrides: { thanksio_fulfillment: 3600 },
    });
    expect(thanks.mode).toBe("signed");
    expect(thanks.expiresInSeconds).toBe(3600);
    expect(ARTWORK_SIGNED_URL_TTL_SECONDS.thanksio_fulfillment).toBeNull();
  });
});
