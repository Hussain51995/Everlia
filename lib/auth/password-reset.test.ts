import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  updatePasswordSchema,
} from "@/lib/validations/auth";
import { resetRateLimitBuckets } from "@/lib/onboarding/rate-limit";

const mockGeneratePasswordResetLink = vi.fn();
const mockSendPasswordResetEmail = vi.fn();
const mockIsEmailVerificationEnabled = vi.fn();
const mockCreateClient = vi.fn();
const mockClearActiveOrganizationCookie = vi.fn();
const mockClearPendingRecoveryCookie = vi.fn();
const mockUpdateSession = vi.fn();

vi.mock("@/lib/auth/email-verification", () => ({
  generatePasswordResetLink: (...args: unknown[]) =>
    mockGeneratePasswordResetLink(...args),
  confirmUserEmailById: vi.fn(),
  parseEmailVerificationToken: vi.fn(),
}));

vi.mock("@/lib/email/send", () => ({
  sendPasswordResetEmail: (...args: unknown[]) =>
    mockSendPasswordResetEmail(...args),
}));

vi.mock("@/lib/auth/config", () => ({
  isEmailVerificationEnabled: () => mockIsEmailVerificationEnabled(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateClient(),
}));

vi.mock("@/lib/supabase/middleware", () => ({
  updateSession: (...args: unknown[]) => mockUpdateSession(...args),
}));

vi.mock("@/lib/auth/active-organization", () => ({
  clearActiveOrganizationCookie: () => mockClearActiveOrganizationCookie(),
}));

vi.mock("@/lib/auth/recovery-session", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/auth/recovery-session")>();
  return {
    ...actual,
    clearPendingRecoveryCookie: () => mockClearPendingRecoveryCookie(),
  };
});

describe("password reset validation schemas", () => {
  it("validates forgotPasswordSchema email", () => {
    expect(forgotPasswordSchema.safeParse({ email: "invalid" }).success).toBe(
      false
    );
    expect(
      forgotPasswordSchema.safeParse({ email: "  User@Example.com " }).success
    ).toBe(true);
  });

  it("enforces matching passwords in updatePasswordSchema", () => {
    const mismatch = updatePasswordSchema.safeParse({
      password: "Password123",
      confirmPassword: "Password456",
    });
    expect(mismatch.success).toBe(false);

    const valid = updatePasswordSchema.safeParse({
      password: "Password123",
      confirmPassword: "Password123",
    });
    expect(valid.success).toBe(true);
  });

  it("enforces different new password in changePasswordSchema", () => {
    const same = changePasswordSchema.safeParse({
      currentPassword: "Password123",
      password: "Password123",
      confirmPassword: "Password123",
    });
    expect(same.success).toBe(false);

    const valid = changePasswordSchema.safeParse({
      currentPassword: "Password123",
      password: "NewPassword456",
      confirmPassword: "NewPassword456",
    });
    expect(valid.success).toBe(true);
  });
});

describe("POST /api/auth/forgot-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitBuckets();
    mockIsEmailVerificationEnabled.mockReturnValue(true);
  });

  it("returns sent:true without leaking when user does not exist", async () => {
    const { POST } = await import("@/app/api/auth/forgot-password/route");
    mockGeneratePasswordResetLink.mockResolvedValue(null);

    const req = new Request("http://localhost:3000/api/auth/forgot-password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.1",
      },
      body: JSON.stringify({ email: "Missing@Example.com" }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { sent: true, resetLink: null },
    });
    expect(mockGeneratePasswordResetLink).toHaveBeenCalledWith(
      "missing@example.com"
    );
    expect(mockSendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("returns 500 when email sending fails instead of falsely succeeding", async () => {
    const { POST } = await import("@/app/api/auth/forgot-password/route");
    mockGeneratePasswordResetLink.mockResolvedValue(
      "http://localhost:3000/auth/callback?token_hash=abc&type=recovery"
    );
    mockSendPasswordResetEmail.mockRejectedValue(new Error("Missing RESEND_API_KEY"));

    const req = new Request("http://localhost:3000/api/auth/forgot-password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.2",
      },
      body: JSON.stringify({ email: "user@example.com" }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(json.success).toBe(false);
    expect(json.error.message).toContain("RESEND_API_KEY");
  });

  it("returns resetLink when email verification is disabled", async () => {
    const { POST } = await import("@/app/api/auth/forgot-password/route");
    mockIsEmailVerificationEnabled.mockReturnValue(false);
    mockGeneratePasswordResetLink.mockResolvedValue(
      "http://localhost:3000/auth/callback?token_hash=dev&type=recovery"
    );

    const req = new Request("http://localhost:3000/api/auth/forgot-password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.3",
      },
      body: JSON.stringify({ email: "dev@example.com" }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: {
        sent: false,
        resetLink:
          "http://localhost:3000/auth/callback?token_hash=dev&type=recovery",
      },
    });
  });

  it("rate limits excessive reset requests for the same email", async () => {
    const { POST } = await import("@/app/api/auth/forgot-password/route");
    mockGeneratePasswordResetLink.mockResolvedValue(null);

    for (let i = 0; i < 5; i += 1) {
      const req = new Request("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `198.51.100.${10 + i}`,
        },
        body: JSON.stringify({ email: "spam@example.com" }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
    }

    const blockedReq = new Request(
      "http://localhost:3000/api/auth/forgot-password",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.99",
        },
        body: JSON.stringify({ email: "spam@example.com" }),
      }
    );
    const blockedRes = await POST(blockedReq);
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get("Retry-After")).toBeTruthy();
  });
});

describe("POST /api/auth/update-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clears recovery cookie and rejects when session is missing", async () => {
    const { POST } = await import("@/app/api/auth/update-password/route");
    mockCreateClient.mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
      },
    });

    const req = new Request("http://localhost:3000/api/auth/update-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        password: "NewPassword123",
        confirmPassword: "NewPassword123",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockClearPendingRecoveryCookie).toHaveBeenCalledTimes(1);
  });

  it("updates password, signs out globally, and clears org and recovery cookies", async () => {
    const { POST } = await import("@/app/api/auth/update-password/route");
    const updateUser = vi.fn().mockResolvedValue({ error: null });
    const signOut = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockReturnValue({
      auth: {
        getUser: vi
          .fn()
          .mockResolvedValue({ data: { user: { id: "user-1" } } }),
        updateUser,
        signOut,
      },
    });

    const req = new Request("http://localhost:3000/api/auth/update-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        password: "NewPassword123",
        confirmPassword: "NewPassword123",
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({
      success: true,
      data: { updated: true, signedOut: true },
    });
    expect(updateUser).toHaveBeenCalledWith({ password: "NewPassword123" });
    expect(signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(mockClearActiveOrganizationCookie).toHaveBeenCalledTimes(1);
    expect(mockClearPendingRecoveryCookie).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/auth/change-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects incorrect current password", async () => {
    const { POST } = await import("@/app/api/auth/change-password/route");
    const updateUser = vi.fn();
    mockCreateClient.mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "user@example.com" } },
        }),
        signInWithPassword: vi
          .fn()
          .mockResolvedValue({ error: { message: "Invalid login credentials" } }),
        updateUser,
      },
    });

    const req = new Request("http://localhost:3000/api/auth/change-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        currentPassword: "WrongPassword1",
        password: "NewPassword123",
        confirmPassword: "NewPassword123",
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error.code).toBe("INVALID_CURRENT_PASSWORD");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("updates password when current password verifies", async () => {
    const { POST } = await import("@/app/api/auth/change-password/route");
    const updateUser = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockReturnValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "user@example.com" } },
        }),
        signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
        updateUser,
      },
    });

    const req = new Request("http://localhost:3000/api/auth/change-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        currentPassword: "OldPassword123",
        password: "NewPassword123",
        confirmPassword: "NewPassword123",
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json).toEqual({ success: true, data: { updated: true } });
    expect(updateUser).toHaveBeenCalledWith({ password: "NewPassword123" });
  });
});

describe("recovery callback and middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  });

  it("redirects expired recovery callback to /reset-password?error=expired and clears cookie", async () => {
    const { GET } = await import("@/app/auth/callback/route");
    mockCreateClient.mockReturnValue({});

    const req = new NextRequest(
      "http://localhost:3000/auth/callback?next=%2Freset-password"
    );
    const res = await GET(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/reset-password?error=expired"
    );
    expect(res.cookies.get("hl_recovery_pending")?.value).toBe("");
  });

  it("blocks /dashboard and /sign-in while hl_recovery_pending is set, but allows /forgot-password", async () => {
    const { middleware } = await import("@/middleware");
    mockUpdateSession.mockImplementation(async () => ({
      response: NextResponse.next(),
      user: { id: "user-1" },
    }));

    const dashboardReq = new NextRequest("http://localhost:3000/dashboard", {
      headers: { cookie: "hl_recovery_pending=1" },
    });
    const dashboardRes = await middleware(dashboardReq);
    expect(dashboardRes.status).toBe(307);
    expect(dashboardRes.headers.get("location")).toBe(
      "http://localhost:3000/reset-password"
    );

    const signInReq = new NextRequest("http://localhost:3000/sign-in", {
      headers: { cookie: "hl_recovery_pending=1" },
    });
    const signInRes = await middleware(signInReq);
    expect(signInRes.status).toBe(307);
    expect(signInRes.headers.get("location")).toBe(
      "http://localhost:3000/reset-password"
    );

    const forgotReq = new NextRequest(
      "http://localhost:3000/forgot-password",
      {
        headers: { cookie: "hl_recovery_pending=1" },
      }
    );
    const forgotRes = await middleware(forgotReq);
    expect(forgotRes.status).toBe(200);
  });
});
