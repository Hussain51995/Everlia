import { describe, expect, it } from "vitest";
import {
  ORGANIZATION_ASSOCIATION_STATUSES,
  OrganizationAssociationError,
  isOrganizationAssociationError,
  membershipAlreadyAssociated,
} from "@/lib/onboarding/membership-guard";

describe("membership-guard", () => {
  it("treats active/pending/suspended/inactive as associations", () => {
    expect(ORGANIZATION_ASSOCIATION_STATUSES).toEqual([
      "active",
      "pending",
      "suspended",
      "inactive",
    ]);
    expect(ORGANIZATION_ASSOCIATION_STATUSES).not.toContain("rejected");
  });

  it("detects association error messages from the database", () => {
    expect(
      isOrganizationAssociationError(
        new Error(
          "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION: a user may belong to at most one organization"
        )
      )
    ).toBe(true);
    expect(isOrganizationAssociationError(new Error("unrelated"))).toBe(false);
    expect(
      isOrganizationAssociationError(new OrganizationAssociationError())
    ).toBe(true);
  });

  it("recognizes same-organization associations as idempotent", () => {
    expect(
      membershipAlreadyAssociated(
        {
          id: "m1",
          organization_id: "org-1",
          user_id: "u1",
          role: "member",
          status: "active",
        },
        "org-1"
      )
    ).toBe(true);
    expect(
      membershipAlreadyAssociated(
        {
          id: "m1",
          organization_id: "org-1",
          user_id: "u1",
          role: "member",
          status: "active",
        },
        "org-2"
      )
    ).toBe(false);
  });
});
