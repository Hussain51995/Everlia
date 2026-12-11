import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  apiError,
  apiSuccess,
  mapAuthError,
  validationError,
} from "@/lib/api/response";
import { getSessionPayload } from "@/lib/auth/session";
import { clearPendingRecoveryCookie } from "@/lib/auth/recovery-session";
import { activatePendingMembershipsForVerifiedUser } from "@/lib/onboarding/activate-memberships";
import { signInSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";

async function findAuthUserByEmail(email: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (error) return null;
  return data.user ?? null;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = signInSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid sign-in data"));
    }

    const email = parsed.data.email.trim().toLowerCase();
    const supabase = createClient();
    const { data: signInData, error } = await supabase.auth.signInWithPassword({
      email,
      password: parsed.data.password,
    });

    if (error) {
      const mapped = mapAuthError(error.message);
      if (mapped.code === "INVALID_CREDENTIALS") {
        try {
          const authUser = await findAuthUserByEmail(email);
          if (authUser && !authUser.email_confirmed_at) {
            return apiError(
              {
                code: "EMAIL_NOT_CONFIRMED",
                message:
                  "Please confirm your email before signing in. Open the latest verification link, or use Resend verification email.",
              },
              401
            );
          }
        } catch {
        }
      }
      return apiError(mapped, 401);
    }

    const signedInUser = signInData.user;
    if (signedInUser?.id && signedInUser.email_confirmed_at) {
      try {
        await activatePendingMembershipsForVerifiedUser({
          userId: signedInUser.id,
          userEmail: signedInUser.email ?? email,
        });
      } catch {
      }
    }

    clearPendingRecoveryCookie();

    const session = await getSessionPayload();

    if (!session) {
      return apiError(
        {
          code: "SESSION_ERROR",
          message: "Signed in but session could not be loaded",
        },
        500
      );
    }

    return apiSuccess({ session });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Sign in failed",
      },
      500
    );
  }
}
