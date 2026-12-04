import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("operational API owner scoping", () => {
  const routes = [
    "app/api/customers/route.ts",
    "app/api/customers/[id]/route.ts",
    "app/api/cards/route.ts",
    "app/api/cards/[id]/route.ts",
    "app/api/campaigns/route.ts",
    "app/api/campaigns/[id]/route.ts",
    "app/api/responses/route.ts",
  ];

  it.each(routes)("%s filters by created_by from the session", (rel) => {
    const src = read(rel);
    expect(src).toContain('.eq("created_by", ctx.user.id)');
  });

  it("campaign enrollment requires ownerId", () => {
    const persist = read("lib/campaigns/persist.ts");
    expect(persist).toContain("ownerId: string");
    expect(persist).toContain(
      "Campaigns may only enroll customers you own in this organization"
    );
  });

  it("campaign lifecycle requires individual ownership", () => {
    const rbac = read("lib/campaigns/rbac.ts");
    expect(rbac).toContain("campaign.created_by !== params.actorUserId");
    expect(rbac).not.toMatch(
      /Only organization owners and admins can manage campaign lifecycle/
    );
  });

  it("materialize binds cards to the customer owner", () => {
    const src = read("lib/cards/materialize.ts");
    expect(src).toContain('.eq("created_by", input.createdBy)');
  });

  it("migration drops permissive org-wide CRM policies and adds owner policies", () => {
    const sql = read(
      "supabase/migrations/048_user_level_operational_ownership.sql"
    );
    expect(sql).toContain(
      'drop policy if exists "Members can view org customers"'
    );
    expect(sql).toContain(
      'drop policy if exists "Members can delete draft org campaigns"'
    );
    expect(sql).toContain("owns_org_record");
    expect(sql).toContain("enforce_immutable_created_by");
    expect(sql).toContain("operational_ownership_ambiguities");
  });
});
