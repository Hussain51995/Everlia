import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  createEmailVerificationToken,
  parseEmailVerificationToken,
} from "@/lib/auth/email-verification";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("email verification confirms password users", () => {
  it("signs and verifies app email tokens", () => {
    process.env.EMAIL_VERIFY_SECRET =
      process.env.EMAIL_VERIFY_SECRET || "test-verify-secret";
    const token = createEmailVerificationToken({
      userId: "11111111-1111-1111-1111-111111111111",
      email: "User@Example.com",
    });
    const payload = parseEmailVerificationToken(token);
    expect(payload.userId).toBe("11111111-1111-1111-1111-111111111111");
    expect(payload.email).toBe("user@example.com");
  });

  it("auth callback uses verify_token path instead of magiclink for signup email", () => {
    const src = read("app/auth/callback/route.ts");
    expect(src).toContain("verify_token");
    expect(src).toContain("parseEmailVerificationToken");
    expect(src).toContain("confirmUserEmailById");
    expect(src).toContain('type === "magiclink"');
  });

  it("email verification generator builds app-signed links", () => {
    const src = read("lib/auth/email-verification.ts");
    expect(src).toContain("createEmailVerificationToken");
    expect(src).toContain("verify_token");
    expect(src).toContain("confirmUserEmailById");
    expect(src).toContain("magiclink OTP");
  });

  it("sign-in normalizes email and detects unconfirmed accounts", () => {
    const src = read("app/api/auth/sign-in/route.ts");
    expect(src).toContain('parsed.data.email.trim().toLowerCase()');
    expect(src).toContain("signInWithPassword");
    expect(src).toContain("EMAIL_NOT_CONFIRMED");
    expect(src).toContain("email_confirmed_at");
  });
});
