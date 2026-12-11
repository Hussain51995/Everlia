import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import {
  confirmUserEmailById,
  parseEmailVerificationToken,
} from "@/lib/auth/email-verification";
import { activatePendingMembershipsForVerifiedUser } from "@/lib/onboarding/activate-memberships";
import {
  getRecoveryCookieOptions,
  RECOVERY_PENDING_COOKIE,
} from "@/lib/auth/recovery-session";

function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );
  }

  return { url, anonKey };
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const verifyToken = searchParams.get("verify_token");
  const nextParam = searchParams.get("next") || "/dashboard";
  const next =
    nextParam.startsWith("/") && !nextParam.startsWith("//")
      ? nextParam
      : "/dashboard";

  const isRecoveryFlow =
    type === "recovery" || next.startsWith("/reset-password");
  const isEmailVerificationFlow =
    !isRecoveryFlow && (next.startsWith("/sign-in") || Boolean(verifyToken));

  const redirectWithVerified = (status: "success" | "error") => {
    const url = new URL("/sign-in", origin);
    url.searchParams.set("verified", status);
    return NextResponse.redirect(url);
  };

  if (verifyToken) {
    try {
      const payload = parseEmailVerificationToken(verifyToken);
      const user = await confirmUserEmailById(payload.userId);
      await activatePendingMembershipsForVerifiedUser({
        userId: payload.userId,
        userEmail: user?.email ?? payload.email,
      });
      return redirectWithVerified("success");
    } catch {
      return redirectWithVerified("error");
    }
  }

  let response = isEmailVerificationFlow
    ? redirectWithVerified("success")
    : NextResponse.redirect(new URL(next, origin));

  const { url, anonKey } = getSupabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  let verifyError: { message: string } | null = null;

  if (tokenHash && type) {
    if (type === "magiclink" && isEmailVerificationFlow) {
      return redirectWithVerified("error");
    }
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    verifyError = error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    verifyError = error;
  } else {
    verifyError = { message: "Missing verification token" };
  }

  if (verifyError) {
    if (isEmailVerificationFlow) {
      return redirectWithVerified("error");
    }
    if (isRecoveryFlow) {
      const errorUrl = new URL("/reset-password", origin);
      errorUrl.searchParams.set("error", "expired");
      const errorResponse = NextResponse.redirect(errorUrl);
      errorResponse.cookies.set(
        RECOVERY_PENDING_COOKIE,
        "",
        getRecoveryCookieOptions(0)
      );
      return errorResponse;
    }
    return NextResponse.redirect(
      new URL("/sign-in?error=auth_callback", origin)
    );
  }

  if (isRecoveryFlow) {
    response.cookies.set(
      RECOVERY_PENDING_COOKIE,
      "1",
      getRecoveryCookieOptions()
    );
  }

  return response;
}
