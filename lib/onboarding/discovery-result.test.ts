import { describe, expect, it } from "vitest";
import { buildDiscoveryResult } from "@/lib/onboarding/discovery-result";
import type { DiscoverableOrganizationSummary } from "@/lib/types/onboarding";

function org(
  partial: Partial<DiscoverableOrganizationSummary> &
    Pick<DiscoverableOrganizationSummary, "id" | "name">
): DiscoverableOrganizationSummary {
  return {
    id: partial.id,
    name: partial.name,
    slug: partial.slug ?? partial.name.toLowerCase().replace(/\s+/g, "-"),
    industryId: partial.industryId ?? "ind-1",
    workspaceType: partial.workspaceType ?? "company",
    joinPolicy: partial.joinPolicy ?? "approval_required",
    matchedDomain: partial.matchedDomain ?? null,
  };
}

describe("buildDiscoveryResult", () => {
  it("returns invalid_email when email/domain missing", () => {
    const result = buildDiscoveryResult({
      email: null,
      domain: null,
      organizations: [],
    });
    expect(result.state).toBe("invalid_email");
  });

  it("returns ready for personal email with all paths", () => {
    const result = buildDiscoveryResult({
      email: "agent@gmail.com",
      domain: "gmail.com",
      organizations: [],
    });
    expect(result.state).toBe("ready");
    if (result.state === "ready") {
      expect(result.paths.canContinueIndependent).toBe(true);
      expect(result.paths.canRequestOrganization).toBe(true);
      expect(result.paths.canUseInvitation).toBe(true);
      expect(result.paths.canJoinListedOrganization).toBe(false);
    }
  });

  it("returns ready for business email with directory orgs", () => {
    const result = buildDiscoveryResult({
      email: "a@acme.com",
      domain: "acme.com",
      organizations: [org({ id: "1", name: "Acme Realty" })],
    });
    expect(result.state).toBe("ready");
    if (result.state === "ready") {
      expect(result.organizations).toHaveLength(1);
      expect(result.paths.canJoinListedOrganization).toBe(true);
    }
  });

  it("does not auto-select an organization", () => {
    const result = buildDiscoveryResult({
      email: "a@shared.com",
      domain: "shared.com",
      organizations: [
        org({ id: "1", name: "Org One" }),
        org({ id: "2", name: "Org Two" }),
      ],
    });
    expect(result.state).toBe("ready");
    if (result.state === "ready") {
      expect(result.organizations).toHaveLength(2);
      expect("preselectedOrganizationId" in result).toBe(false);
    }
  });
});
