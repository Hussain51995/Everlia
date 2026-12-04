import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

function exists(rel: string) {
  return existsSync(join(root, rel));
}

describe("Phase 7 production-readiness contracts", () => {
  it("retains required Phase 2–4 migrations in repo", () => {
    for (const file of [
      "supabase/migrations/045_single_organization_membership.sql",
      "supabase/migrations/046_add_withdrawn_membership_status.sql",
      "supabase/migrations/047_organization_discovery_and_join_requests.sql",
      "supabase/migrations/048_user_level_operational_ownership.sql",
    ]) {
      expect(exists(file)).toBe(true);
    }
  });

  it("removed obsolete domain-gated signup UI and unused org-request APIs", () => {
    expect(exists("components/auth/signup/EmailStep.tsx")).toBe(false);
    expect(exists("components/auth/signup/DiscoveryStep.tsx")).toBe(false);
    expect(exists("hooks/auth/use-organizations.ts")).toBe(false);
    expect(exists("app/api/onboarding/create-organization/route.ts")).toBe(
      false
    );
    expect(exists("app/api/onboarding/request-organization/route.ts")).toBe(
      false
    );
    expect(
      exists("app/api/onboarding/register-organization-request/route.ts")
    ).toBe(false);
    expect(exists("app/api/auth/check-email/route.ts")).toBe(false);
  });

  it("keeps join/invite/ownership surfaces; create path is company", () => {
    expect(exists("lib/auth/ownership.ts")).toBe(true);
    expect(exists("app/api/onboarding/request-membership/route.ts")).toBe(true);
    expect(exists("app/api/onboarding/discover/route.ts")).toBe(true);
    expect(read("lib/onboarding/discover.ts")).not.toContain(
      "discover_organizations_by_verified_domain"
    );
    expect(read("lib/onboarding/independent.ts")).toContain(
      'workspaceType: "company"'
    );
    expect(read("lib/onboarding/register-account.ts")).toContain(
      'workspaceType: "company"'
    );
  });

  it("documents single-org + ownership architecture", () => {
    const arch = read("docs/architecture/auth-membership-ownership.md");
    expect(arch).toContain("Single-organization membership");
    expect(arch).toContain("Individual operational ownership");
    expect(arch).toContain("company");
    expect(exists("docs/security/rls-and-authorization.md")).toBe(true);
  });

  it("does not export multi-org switching hooks", () => {
    const barrel = read("hooks/auth/index.ts");
    expect(barrel).not.toContain("useSetActiveOrganization");
    expect(barrel).not.toContain("useOrganizations");
    expect(barrel).not.toContain("useCheckEmail");
    expect(read("stores/auth-store.ts")).not.toContain(
      "setActiveOrganization:"
    );
  });
});
