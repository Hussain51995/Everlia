import {
  apiError,
  apiSuccess,
  mapAuthError,
  validationError,
} from "@/lib/api/response";
import { isEmailVerificationEnabled } from "@/lib/auth/config";
import { resendVerificationEmail } from "@/lib/auth/email-verification";
import { rollbackAuthSignup } from "@/lib/auth/rollback-signup";
import { getSessionPayload } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { assertActiveOrganization } from "@/lib/auth/join-organization";
import { activatePendingMembershipsForVerifiedUser } from "@/lib/onboarding/activate-memberships";
import { signUpSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";

export async function POST(request: Request) {
  let createdUserId: string | null = null;

  try {
    const body = await request.json();
    const parsed = signUpSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid signup data"));
    }

    const {
      email: rawEmail,
      password,
      firstName,
      lastName,
      phone,
      workEmail,
      usLicenseNumber,
      usLicenseState,
      organizationId,
    } = parsed.data;
    const email = rawEmail.trim().toLowerCase();

    await assertActiveOrganization(organizationId);

    const emailVerificationEnabled = isEmailVerificationEnabled();
    const metadata: Record<string, string | boolean | null> = {
      first_name: firstName,
      last_name: lastName,
      phone: phone || null,
      work_email: workEmail?.trim().toLowerCase() || null,
      us_license_number: usLicenseNumber.trim(),
      us_license_state: usLicenseState?.trim().toUpperCase() || null,
      organization_id: organizationId,
    };

    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: !emailVerificationEnabled,
      user_metadata: metadata,
    });

    if (error) {
      return apiError(mapAuthError(error.message), 400);
    }

    createdUserId = data.user?.id ?? null;

    try {
      if (emailVerificationEnabled) {
        await resendVerificationEmail(email, firstName, data.user?.id);
        return apiSuccess({
          user: data.user
            ? { id: data.user.id, email: data.user.email ?? null }
            : null,
          session: null,
          requiresEmailConfirmation: true,
          emailVerificationEnabled,
          verificationLink: null,
        });
      }

      if (data.user?.id) {
        await activatePendingMembershipsForVerifiedUser({
          userId: data.user.id,
          userEmail: data.user.email ?? email,
        });
      }

      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError) {
        throw new Error(signInError.message);
      }

      const session = await getSessionPayload();

      return apiSuccess({
        user: data.user
          ? { id: data.user.id, email: data.user.email ?? null }
          : null,
        session,
        requiresEmailConfirmation: false,
        emailVerificationEnabled,
        verificationLink: null,
      });
    } catch (postCreateError) {
      await rollbackAuthSignup({ userId: createdUserId });
      const message =
        postCreateError instanceof Error
          ? postCreateError.message
          : "Sign up failed";
      return apiError(mapAuthError(message), 400);
    }
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message: error instanceof Error ? error.message : "Sign up failed",
      },
      500
    );
  }
}
