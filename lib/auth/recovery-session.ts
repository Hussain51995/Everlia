import { cookies } from "next/headers";

export const RECOVERY_PENDING_COOKIE = "hl_recovery_pending";
export const RECOVERY_PENDING_MAX_AGE_SECONDS = 60 * 30;

export function getRecoveryCookieOptions(
  maxAge = RECOVERY_PENDING_MAX_AGE_SECONDS
) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge,
  };
}

export function hasPendingRecoveryCookie(): boolean {
  return cookies().get(RECOVERY_PENDING_COOKIE)?.value === "1";
}

export function setPendingRecoveryCookie() {
  cookies().set(
    RECOVERY_PENDING_COOKIE,
    "1",
    getRecoveryCookieOptions()
  );
}

export function clearPendingRecoveryCookie() {
  cookies().set(
    RECOVERY_PENDING_COOKIE,
    "",
    getRecoveryCookieOptions(0)
  );
}
