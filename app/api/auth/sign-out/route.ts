import { createClient } from "@/lib/supabase/server";
import { apiError, apiSuccess } from "@/lib/api/response";
import { clearActiveOrganizationCookie } from "@/lib/auth/active-organization";

export async function POST() {
  try {
    const supabase = createClient();
    clearActiveOrganizationCookie();

    const { error } = await supabase.auth.signOut();

    if (error) {
      return apiSuccess({ signedOut: true, warning: error.message });
    }

    return apiSuccess({ signedOut: true });
  } catch (error) {
    try {
      clearActiveOrganizationCookie();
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
