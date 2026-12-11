import { createClient } from "@/lib/supabase/server";
import {
  apiError,
  apiSuccess,
  mapAuthError,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { clearActiveOrganizationCookie } from "@/lib/auth/active-organization";
import { clearPendingRecoveryCookie } from "@/lib/auth/recovery-session";
import { updatePasswordSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = updatePasswordSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid password"));
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      clearPendingRecoveryCookie();
      return unauthorizedError("Recovery session expired. Request a new link.");
    }

    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });

    if (error) {
      return apiError(mapAuthError(error.message), 400);
    }

    const { error: globalSignOutError } = await supabase.auth.signOut({
      scope: "global",
    });
    if (globalSignOutError) {
      await supabase.auth.signOut();
    }

    clearActiveOrganizationCookie();
    clearPendingRecoveryCookie();

    return apiSuccess({ updated: true, signedOut: true });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to update password",
      },
      500
    );
  }
}
