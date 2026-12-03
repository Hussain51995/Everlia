import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveJoinMembershipIntent } from "@/lib/onboarding/join-policy";

const migration = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/045_single_organization_membership.sql"
  ),
  "utf8"
);

describe("single-organization concurrency & security controls", () => {
  it("migration inventories conflicts without deleting memberships", () => {
    expect(migration).toContain("membership_association_conflicts");
    expect(migration).toContain("insert into public.membership_association_conflicts");
    expect(migration).not.toMatch(
      /delete from public\.organization_members/i
    );
  });

  it("migration enforces association uniqueness via trigger + optional index", () => {
    expect(migration).toContain("enforce_single_organization_association");
    expect(migration).toContain(
      "organization_members_one_association_per_user_idx"
    );
    expect(migration).toContain("'pending'::public.membership_status");
    expect(migration).toContain("'suspended'::public.membership_status");
    expect(migration).toContain("'inactive'::public.membership_status");
  });

  it("migration provides atomic claim + hardened owner/independent RPCs", () => {
    expect(migration).toContain("claim_organization_membership");
    expect(migration).toContain("for update");
    expect(migration).toContain("assign_organization_owner");
    expect(migration).toContain("provision_independent_workspace");
  });

  it("migration retires verified_domain eligibility", () => {
    expect(migration).toContain(
      "join_policy = 'approval_required'::public.organization_join_policy"
    );
    expect(migration).toContain(
      "where join_policy = 'verified_domain'::public.organization_join_policy"
    );
    expect(migration).toContain(
      "Domain verification must never grant membership"
    );
  });

  it("join policy never returns domain_mismatch", () => {
    const cases = [
      resolveJoinMembershipIntent({
        policy: "verified_domain",
        hasInvitation: false,
        organizationName: "Acme",
      }),
      resolveJoinMembershipIntent({
        policy: "invite_only",
        hasInvitation: false,
        organizationName: "Acme",
      }),
      resolveJoinMembershipIntent({
        policy: "approval_required",
        hasInvitation: false,
        organizationName: "Acme",
      }),
    ];

    for (const intent of cases) {
      if (intent.kind === "blocked") {
        expect(intent.activation).not.toBe("domain_mismatch" as never);
      }
    }
  });
});
