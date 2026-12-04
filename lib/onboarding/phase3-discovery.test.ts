import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveJoinMembershipIntent } from "@/lib/onboarding/join-policy";
import { ORGANIZATION_ASSOCIATION_STATUSES } from "@/lib/onboarding/membership-guard";

const migration046 = readFileSync(
  resolve(process.cwd(), "supabase/migrations/046_add_withdrawn_membership_status.sql"),
  "utf8"
);
const migration047 = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/047_organization_discovery_and_join_requests.sql"
  ),
  "utf8"
);

describe("Phase 3 discovery and join-request contracts", () => {
  it("adds withdrawn without treating it as an association", () => {
    expect(migration046).toContain("add value if not exists 'withdrawn'");
    expect(ORGANIZATION_ASSOCIATION_STATUSES).not.toContain("withdrawn");
    expect(ORGANIZATION_ASSOCIATION_STATUSES).toContain("pending");
  });

  it("search RPC returns only public-safe fields and blocks associated users", () => {
    expect(migration047).toContain("search_discoverable_organizations");
    expect(migration047).toContain("logo_url");
    expect(migration047).toContain("public_city");
    expect(migration047).toContain("public_description");
    expect(migration047).toContain("user_has_organization_association");
    expect(migration047).not.toContain("customer");
    expect(migration047).not.toContain("billing");
  });

  it("supports withdraw + atomic approve RPCs", () => {
    expect(migration047).toContain("withdraw_pending_membership_request");
    expect(migration047).toContain("approve_pending_membership_request");
    expect(migration047).toContain("role = 'member'::public.organization_role");
  });

  it("notifications table is user-scoped with no client insert policy", () => {
    expect(migration047).toContain("create table if not exists public.notifications");
    expect(migration047).toContain("Users can view own notifications");
    expect(migration047).toContain("create_user_notification");
    expect(migration047).not.toMatch(
      /create policy ".*insert.*notifications"/i
    );
  });

  it("join policy still never domain-gates membership", () => {
    const intent = resolveJoinMembershipIntent({
      policy: "verified_domain",
      hasInvitation: false,
      organizationName: "Acme",
    });
    expect(intent.kind).toBe("upsert");
    if (intent.kind === "upsert") {
      expect(intent.targetStatus).toBe("pending");
    }
  });

  it("app wires discovery search, withdraw, and pending UX routes", () => {
    const searchRoute = readFileSync(
      resolve(process.cwd(), "app/api/organizations/search/route.ts"),
      "utf8"
    );
    const withdrawRoute = readFileSync(
      resolve(
        process.cwd(),
        "app/api/onboarding/withdraw-membership-request/route.ts"
      ),
      "utf8"
    );
    const pendingPage = readFileSync(
      resolve(process.cwd(), "app/dashboard/pending-membership/page.tsx"),
      "utf8"
    );
    expect(searchRoute).toContain("searchDiscoverableOrganizations");
    expect(searchRoute).toContain("EMAIL_UNVERIFIED");
    expect(withdrawRoute).toContain("withdrawPendingMembershipRequest");
    expect(pendingPage).toContain("PendingMembershipPanel");
  });
});
