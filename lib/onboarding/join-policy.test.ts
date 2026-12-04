import { describe, expect, it } from "vitest";
import { resolveJoinMembershipIntent } from "@/lib/onboarding/join-policy";

describe("resolveJoinMembershipIntent", () => {
  it("blocks invite_only without invitation", () => {
    const intent = resolveJoinMembershipIntent({
      policy: "invite_only",
      hasInvitation: false,
      organizationName: "Acme",
    });
    expect(intent.kind).toBe("blocked");
    if (intent.kind === "blocked") {
      expect(intent.activation).toBe("invitation_required");
    }
  });

  it("treats legacy verified_domain as approval_required without invitation", () => {
    const intent = resolveJoinMembershipIntent({
      policy: "verified_domain",
      hasInvitation: false,
      organizationName: "Acme",
    });
    expect(intent.kind).toBe("upsert");
    if (intent.kind === "upsert") {
      expect(intent.targetStatus).toBe("pending");
      expect(intent.requiresVerifiedEmailForActive).toBe(false);
    }
  });

  it("activates immediately with invitation even for approval_required", () => {
    const intent = resolveJoinMembershipIntent({
      policy: "approval_required",
      hasInvitation: true,
      organizationName: "Acme",
    });
    expect(intent.kind).toBe("upsert");
    if (intent.kind === "upsert") {
      expect(intent.targetStatus).toBe("active");
    }
  });

  it("creates pending membership for approval_required without invitation", () => {
    const intent = resolveJoinMembershipIntent({
      policy: "approval_required",
      hasInvitation: false,
      organizationName: "Acme Realty",
    });
    expect(intent.kind).toBe("upsert");
    if (intent.kind === "upsert") {
      expect(intent.targetStatus).toBe("pending");
      expect(intent.pendingMessage).toContain("admin must approve");
    }
  });
});
