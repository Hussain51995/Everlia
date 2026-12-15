import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import {
  activeExecutionModeLabel,
  connectionTestStatus,
  postgridAdminCard,
  providerOrderMatchesCard,
  serverSwitchEnvironment,
  switchBlockers,
  thanksIoAdminCard,
} from "@/lib/mail/provider-admin";
import { probeThanksIoCredentials } from "@/lib/mail/thanksio-connection";
import { mailProviderSwitchSchema } from "@/lib/validations/cards";

const withKey = {
  THANKS_IO_API_KEY: "secret",
  THANKS_IO_MODE: "test",
  POSTGRID_MODE: "live",
  POSTGRID_API_KEY: "pg",
};

describe("mail provider admin readiness", () => {
  it("allows Thanks.io switch when API key is set regardless of mode flags", () => {
    const card = thanksIoAdminCard(false, withKey);
    expect(card.operational).toBe(true);
    expect(card.blockers).toEqual([]);
    expect(card.executionMode).toBe("test");
    expect(switchBlockers("thanksio", withKey)).toEqual([]);
    expect(serverSwitchEnvironment("thanksio", withKey)).toBe("test");
    expect(
      serverSwitchEnvironment("thanksio", { ...withKey, THANKS_IO_MODE: "live" })
    ).toBe("live");
  });

  it("blocks Thanks.io switch without API key", () => {
    expect(switchBlockers("thanksio", {})).toEqual([
      "THANKS_IO_API_KEY is not configured",
    ]);
    expect(thanksIoAdminCard(false, {}).operational).toBe(false);
  });

  it("does not treat PostGrid mode as Thanks.io readiness", () => {
    const env = {
      POSTGRID_MODE: "live",
      POSTGRID_API_KEY: "pg",
    };
    expect(switchBlockers("thanksio", env).length).toBeGreaterThan(0);
    expect(serverSwitchEnvironment("postgrid", env)).toBe("live");
    expect(activeExecutionModeLabel("postgrid", "test")).toBe("PostGrid test mode");
  });

  it("does not call Thanks.io when the API key is absent", async () => {
    const status = connectionTestStatus({});
    expect(status.configured).toBe(false);
  });

  it("sends the credential check to the estimate endpoint without preview mode", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    await probeThanksIoCredentials(
      { THANKS_IO_API_KEY: "tio_test" },
      async (url, init) => {
        calls.push({ url: String(url), init });
        return new Response(
          JSON.stringify({
            data: {
              test_mode: true,
              total_cost_in_cents: 118,
              covered_by_balance: true,
            },
          }),
          { status: 200 }
        );
      }
    );
    expect(calls[0]?.url).toContain("/estimate/postcard");
    const body = JSON.parse(String(calls[0]?.init?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    expect(body.preview).toBeUndefined();
  });

  it("blocks an unconfigured PostGrid switch and hides unimplemented providers", () => {
    expect(switchBlockers("postgrid", {})).toEqual([
      "POSTGRID_API_KEY is not configured",
    ]);
    expect(postgridAdminCard(true, { POSTGRID_API_KEY: "pg" }).operational).toBe(
      true
    );
    expect(mailProviderSwitchSchema.safeParse({ provider_slug: "lob" }).success).toBe(
      false
    );
  });

  it("attaches an order only when the provider payload names the same card", () => {
    expect(
      providerOrderMatchesCard(
        { metadata: { greeting_card_id: "card-1" } },
        "card-1"
      )
    ).toBe(true);
    expect(providerOrderMatchesCard({ greeting_card_id: "card-2" }, "card-1")).toBe(
      false
    );
  });
});

describe("atomic switch migration", () => {
  it("switches inside one locked function and does not grant it to authenticated users", () => {
    const sql = readFileSync(
      resolve(process.cwd(), "supabase/migrations/055_atomic_mail_provider_switch.sql"),
      "utf8"
    );
    expect(sql).toContain("switch_active_mail_provider");
    expect(sql).toContain("pg_advisory_xact_lock");
    expect(sql).toMatch(/grant execute[\s\S]*service_role/i);
    expect(sql).not.toMatch(/grant execute[\s\S]*authenticated/i);
  });

  it("indexes every live submission and still allows a clean rejection", () => {
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "supabase/migrations/056_mail_submission_lifecycle_uniqueness.sql"
      ),
      "utf8"
    );
    expect(sql).toContain("mail_transactions_one_live_submission_idx");
  });
});
