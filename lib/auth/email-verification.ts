import { createHmac, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getAppUrl } from "@/lib/auth/session";
import { sendVerificationEmail } from "@/lib/email/send";

type EmailOtpType = "magiclink" | "recovery" | "signup" | "invite" | "email";

const VERIFY_TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24h

function getVerifySecret() {
  const secret =
    process.env.EMAIL_VERIFY_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  if (!secret) {
    throw new Error("EMAIL_VERIFY_SECRET or SUPABASE_SERVICE_ROLE_KEY is required");
  }
  return secret;
}

export type EmailVerificationPayload = {
  userId: string;
  email: string;
  exp: number;
};

export function createEmailVerificationToken(input: {
  userId: string;
  email: string;
  expiresInMs?: number;
}) {
  const payload: EmailVerificationPayload = {
    userId: input.userId,
    email: input.email.trim().toLowerCase(),
    exp: Date.now() + (input.expiresInMs ?? VERIFY_TOKEN_TTL_MS),
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getVerifySecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function parseEmailVerificationToken(
  token: string
): EmailVerificationPayload {
  const [body, sig] = token.split(".");
  if (!body || !sig) {
    throw new Error("Invalid verification token");
  }

  const expected = createHmac("sha256", getVerifySecret())
    .update(body)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    throw new Error("Invalid verification token signature");
  }

  const payload = JSON.parse(
    Buffer.from(body, "base64url").toString("utf8")
  ) as EmailVerificationPayload;

  if (!payload?.userId || !payload?.email || !payload?.exp) {
    throw new Error("Invalid verification token payload");
  }
  if (Date.now() > payload.exp) {
    throw new Error("Verification link has expired");
  }

  return {
    userId: payload.userId,
    email: payload.email.trim().toLowerCase(),
    exp: payload.exp,
  };
}

function buildAppVerifyUrl(token: string) {
  const url = new URL("/auth/callback", getAppUrl());
  url.searchParams.set("verify_token", token);
  url.searchParams.set("next", "/sign-in");
  return url.toString();
}

function buildSupabaseOtpCallbackUrl(params: {
  tokenHash: string;
  type: EmailOtpType;
  next: string;
}) {
  const url = new URL("/auth/callback", getAppUrl());
  url.searchParams.set("token_hash", params.tokenHash);
  url.searchParams.set("type", params.type);
  url.searchParams.set("next", params.next);
  return url.toString();
}

async function resolveAuthUserIdByEmail(email: string): Promise<string> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!data.user?.id) {
    throw new Error("No account found for this email");
  }
  return data.user.id;
}

export async function generateEmailVerificationLink(
  email: string,
  userId?: string
) {
  const normalized = email.trim().toLowerCase();
  const id = userId ?? (await resolveAuthUserIdByEmail(normalized));
  const token = createEmailVerificationToken({
    userId: id,
    email: normalized,
  });
  return buildAppVerifyUrl(token);
}

function isUserNotFoundError(error: {
  message?: string;
  status?: number;
  code?: string;
}) {
  const msg = (error.message ?? "").toLowerCase();
  return (
    error.status === 404 ||
    error.code === "user_not_found" ||
    msg.includes("user not found") ||
    msg.includes("no user") ||
    msg.includes("unable to find user")
  );
}

export async function generatePasswordResetLink(
  email: string
): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email: email.trim().toLowerCase(),
    options: {
      redirectTo: `${getAppUrl()}/auth/callback?next=${encodeURIComponent("/reset-password")}`,
    },
  });

  if (error) {
    if (isUserNotFoundError(error)) {
      return null;
    }
    throw new Error(error.message);
  }

  const tokenHash = data.properties?.hashed_token;
  if (!tokenHash) {
    throw new Error("Failed to generate email link token");
  }

  return buildSupabaseOtpCallbackUrl({
    tokenHash,
    type: "recovery",
    next: "/reset-password",
  });
}

export async function resendVerificationEmail(
  email: string,
  firstName?: string | null,
  userId?: string
) {
  const verifyUrl = await generateEmailVerificationLink(email, userId);
  await sendVerificationEmail({
    to: email.trim().toLowerCase(),
    verifyUrl,
    firstName,
  });
  return { verifyUrl };
}

export async function confirmUserEmailById(userId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.updateUserById(userId, {
    email_confirm: true,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data.user;
}
