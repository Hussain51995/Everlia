import {
  apiError,
  apiSuccess,
  mapAuthError,
  validationError,
} from "@/lib/api/response";
import { isEmailVerificationEnabled } from "@/lib/auth/config";
import { resendVerificationEmail } from "@/lib/auth/email-verification";
import { getSessionPayload } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { assertActiveOrganization } from "@/lib/auth/join-organization";
import { activatePendingMembershipsForVerifiedUser } from "@/lib/onboarding/activate-memberships";
import { signUpSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = signUpSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid signup data"));
    }

    const {
      email,
      password,
      firstName,
      lastName,
      phone,
      workEmail,
      usLicenseNumber,
      usLicenseState,
      organizationId,
    } = parsed.data;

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

    if (emailVerificationEnabled) {
      await resendVerificationEmail(email, firstName);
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
      return apiError(mapAuthError(signInError.message), 400);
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
