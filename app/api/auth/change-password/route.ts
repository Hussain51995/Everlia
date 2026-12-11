import { createClient } from "@/lib/supabase/server";
import {
  apiError,
  apiSuccess,
  mapAuthError,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { changePasswordSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid password"));
    }

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !user.email) {
      return unauthorizedError();
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: parsed.data.currentPassword,
    });

    if (verifyError) {
      return apiError(
        {
          code: "INVALID_CURRENT_PASSWORD",
          message: "Current password is incorrect",
        },
        400
      );
    }

    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });

    if (error) {
      return apiError(mapAuthError(error.message), 400);
    }

    return apiSuccess({ updated: true });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to change password",
      },
      500
    );
  }
}
