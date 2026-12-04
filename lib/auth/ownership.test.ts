import { describe, expect, it } from "vitest";
import { ownedByFilter } from "@/lib/auth/ownership";
import type { OrgContext } from "@/lib/cards/require-org";

function fakeCtx(overrides?: Partial<OrgContext>): OrgContext {
  return {
    organizationId: "org-a",
    industryId: null,
    user: { id: "user-1" } as OrgContext["user"],
    session: {} as OrgContext["session"],
    ...overrides,
  };
}

describe("ownedByFilter", () => {
  it("exposes org + individual owner from the verified context", () => {
    expect(ownedByFilter(fakeCtx())).toEqual({
      organizationId: "org-a",
      ownerId: "user-1",
    });
  });

  it("never trusts a different implied owner than the session user", () => {
    const ctx = fakeCtx({
      user: { id: "user-2" } as OrgContext["user"],
    });
    expect(ownedByFilter(ctx).ownerId).toBe("user-2");
    expect(ownedByFilter(ctx).ownerId).not.toBe("user-1");
  });
});
