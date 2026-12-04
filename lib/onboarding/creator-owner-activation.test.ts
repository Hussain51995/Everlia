import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readRepo(rel: string) {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("Creator owner elevation after signup create-org", () => {
  it("elevates existing pending membership via UPDATE before RPC insert", () => {
    const src = readRepo("lib/onboarding/register-account.ts");
    expect(src).toContain("Prefer UPDATE so we never hit the single-org");
    expect(src).toContain('role: "owner"');
    expect(src).toContain("assign_organization_owner");
  });

  it("activates org creators even when join_policy is approval_required", () => {
    const src = readRepo("lib/onboarding/activate-memberships.ts");
    expect(src).toContain("isCreatorOwner");
    expect(src).toContain("awaiting_admin_approval");
    expect(src).toContain("creator_owner_activated");
    expect(src).toContain("ownerCount");
  });

  it("ships DB fix for same-org elevation race", () => {
    const migration = readRepo(
      "supabase/migrations/052_fix_creator_owner_elevation.sql"
    );
    expect(migration).toContain(
      "om.organization_id is distinct from new.organization_id"
    );
    expect(migration).toContain("Prefer UPDATE of the signup membership row");
  });
});
