import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildDashboardStats } from "@/lib/dashboard/stats";
import type { CardResponse, Customer, GreetingCard } from "@/lib/types/cards";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("Phase 5 dashboard isolation", () => {
  it("aggregates only the supplied personal datasets", () => {
    const mine: Customer[] = [
      {
        id: "c1",
        organization_id: "org",
        created_by: "user-1",
        first_name: "A",
        last_name: "One",
        email: null,
        phone: null,
        address_line1: "1 Main",
        address_line2: null,
        city: "Austin",
        province_or_state: "TX",
        postal_or_zip: "78701",
        country_code: "US",
        property_address: null,
        created_at: "2026-03-01T00:00:00.000Z",
        updated_at: "2026-03-01T00:00:00.000Z",
      } as Customer,
    ];
    const cards: GreetingCard[] = [];
    const responses: CardResponse[] = [];
    const stats = buildDashboardStats(mine, cards, responses);
    expect(stats.metrics[0]?.value).toBe("1");
    expect(stats.metrics[0]?.subtitle).toBe("your clients");
  });

  it("campaign wizard customer step uses owner-scoped customer hook", () => {
    const src = read(
      "components/dashboard/campaigns/wizard/StepCustomers.tsx"
    );
    expect(src).toContain("useCustomers()");
    expect(src).toContain("ownerId");
    expect(src).not.toMatch(
      /customerKeys\.list\(organizationId\)\s*,?\s*\n\s*enabled: Boolean\(organizationId\)/
    );
  });

  it("auth identity changes clear private client caches", () => {
    const src = read("hooks/auth/use-auth-mutations.ts");
    expect(src).toContain("clearPrivateClientState");
    expect(src.match(/clearPrivateClientState/g)?.length ?? 0).toBeGreaterThanOrEqual(
      4
    );
  });

  it("sign-out always clears local session and private caches", () => {
    const src = read("hooks/auth/use-auth-mutations.ts");
    expect(src).toContain("export function useSignOut");
    expect(src).toContain("onSettled");
    expect(src).toMatch(/onSettled:[\s\S]*clearSession\(\)/);
    expect(src).toMatch(/onSettled:[\s\S]*clearPrivateClientState\(queryClient\)/);
    expect(src).toMatch(
      /mutationFn:[\s\S]*catch[\s\S]*signedOut: false/
    );

    const route = read("app/api/auth/sign-out/route.ts");
    expect(route.indexOf("clearActiveOrganizationCookie()")).toBeLessThan(
      route.indexOf("supabase.auth.signOut()")
    );
    expect(route).toContain("apiSuccess({ signedOut: true, warning:");
  });

  it("notifications query key includes user id", () => {
    const src = read("components/dashboard/DashboardHeader.tsx");
    expect(src).toContain('["notifications", userId ?? "none"]');
  });

  it("campaign wizard drafts are namespaced by org and user", () => {
    const src = read("stores/campaign-wizard-store.ts");
    expect(src).toContain("CAMPAIGN_WIZARD_STORAGE_PREFIX");
    expect(src).toContain("organizationId");
    expect(src).toContain("userId");
    expect(src).not.toContain("localStorage.getItem(name)");
  });

  it("documents that customers have no org-wide email uniqueness", () => {
    const sql004 = read("supabase/migrations/004_greeting_cards.sql");
    expect(sql004).not.toMatch(
      /unique\s*\(\s*organization_id\s*,\s*email/i
    );
  });
});
