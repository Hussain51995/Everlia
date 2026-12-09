import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("signup rollback on post-create failure", () => {
  it("exposes a shared rollback helper that deletes the auth user then org", () => {
    const src = read("lib/auth/rollback-signup.ts");
    expect(src).toContain("export async function rollbackAuthSignup");
    expect(src).toContain("admin.auth.admin.deleteUser");
    expect(src).toContain('.from("organizations").delete()');
    expect(src.indexOf("deleteUser")).toBeLessThan(
      src.indexOf('.from("organizations").delete()')
    );
  });

  it("join sign-up rolls back the created user if email or post-create steps fail", () => {
    const src = read("app/api/auth/sign-up/route.ts");
    expect(src).toContain('from "@/lib/auth/rollback-signup"');
    expect(src).toContain("rollbackAuthSignup");
    expect(src).toContain("createdUserId");
    expect(src).toMatch(
      /resendVerificationEmail[\s\S]*rollbackAuthSignup\(\{\s*userId: createdUserId\s*\}\)/
    );
  });

  it("independent and org-request registration roll back user and org", () => {
    const src = read("lib/onboarding/register-account.ts");
    expect(src).toContain('from "@/lib/auth/rollback-signup"');
    expect(src).toContain("rollbackAuthSignup");
    expect(src).toMatch(
      /rollbackAuthSignup\(\{\s*userId: user\?\.id \?\? null,\s*organizationId: org\.id,\s*\}\)/
    );
    expect(
      src.match(/rollbackAuthSignup\(\{\s*organizationId: org\.id\s*\}\)/g)
        ?.length ?? 0
    ).toBeGreaterThanOrEqual(2);
  });

  it("createPendingUser rolls back the auth user on email or session setup failure", () => {
    const src = read("lib/auth/pending-user.ts");
    expect(src).toContain('from "@/lib/auth/rollback-signup"');
    expect(src).toContain("rollbackAuthSignup");
    expect(src).toMatch(/rollbackAuthSignup\(\{\s*userId\s*\}\)/);
  });
});
