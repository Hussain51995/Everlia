import { createClient } from "@/lib/supabase/server";
import { apiError, apiSuccess } from "@/lib/api/response";
import { clearActiveOrganizationCookie } from "@/lib/auth/active-organization";
import { clearPendingRecoveryCookie } from "@/lib/auth/recovery-session";

export async function POST() {
  try {
    const supabase = createClient();
    clearActiveOrganizationCookie();
    clearPendingRecoveryCookie();

    const { error } = await supabase.auth.signOut();

    if (error) {
      return apiSuccess({ signedOut: true, warning: error.message });
    }

    return apiSuccess({ signedOut: true });
  } catch (error) {
    try {
      clearActiveOrganizationCookie();
      clearPendingRecoveryCookie();
    } catch {
    }
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Sign out failed",
      },
      500
    );
  }
}
