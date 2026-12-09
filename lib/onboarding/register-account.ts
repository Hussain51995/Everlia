import { createAdminClient } from "@/lib/supabase/admin";
import { isEmailVerificationEnabled } from "@/lib/auth/config";
import { resendVerificationEmail } from "@/lib/auth/email-verification";
import { rollbackAuthSignup } from "@/lib/auth/rollback-signup";
import {
  slugifyOrganizationName,
  withSlugSuffix,
} from "@/lib/auth/slugify";
import { activatePendingMembershipsForVerifiedUser } from "@/lib/onboarding/activate-memberships";
import { extractEmailDomain } from "@/lib/onboarding/normalize-email";

export type RegisterAccountResult = {
  user: { id: string; email: string | null } | null;
  organizationId: string;
  organizationName: string;
  requiresEmailConfirmation: boolean;
  emailVerificationEnabled: boolean;
  verificationLink: string | null;
  path: "independent" | "organization_request" | "join";
};

async function assertActiveIndustry(industryId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("industries")
    .select("id")
    .eq("id", industryId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Selected industry is invalid or inactive");
}

async function insertOrganization(params: {
  industryId: string;
  name: string;
  workspaceType: "company" | "team" | "independent";
  joinPolicy: "invite_only" | "approval_required";
  onboardingStatus: "pending" | "active";
  isActive: boolean;
  isDiscoverable?: boolean;
  createdBy?: string | null;
}) {
  const admin = createAdminClient();
  const baseSlug = slugifyOrganizationName(params.name);
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const slug = withSlugSuffix(baseSlug, attempt);
    const { data, error } = await admin
      .from("organizations")
      .insert({
        industry_id: params.industryId,
        name: params.name.trim(),
        slug,
        is_active: params.isActive,
        workspace_type: params.workspaceType,
        onboarding_status: params.onboardingStatus,
        join_policy: params.joinPolicy,
        is_discoverable: params.isDiscoverable ?? true,
        created_by: params.createdBy ?? null,
      })
      .select("id, name")
      .single();

    if (!error && data) {
      return { id: data.id as string, name: data.name as string };
    }

    lastError = error?.message ?? "Failed to create organization";
    if (error?.code === "23505") continue;
    throw new Error(lastError);
  }

  throw new Error(lastError ?? "Failed to create organization");
}

async function createAuthUser(params: {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  workEmail?: string;
  usLicenseNumber?: string;
  usLicenseState?: string;
  organizationId: string;
  emailConfirm: boolean;
}) {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: params.email,
    password: params.password,
    email_confirm: params.emailConfirm,
    user_metadata: {
      first_name: params.firstName,
      last_name: params.lastName,
      phone: params.phone || null,
      work_email: params.workEmail?.trim().toLowerCase() || null,
      us_license_number: params.usLicenseNumber?.trim() || null,
      us_license_state: params.usLicenseState?.trim().toUpperCase() || null,
      organization_id: params.organizationId,
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  return data.user;
}

async function elevateToOwner(params: {
  userId: string;
  organizationId: string;
  status?: "pending" | "active";
}) {
  const admin = createAdminClient();
  const status = params.status ?? "pending";

  const { data: existing, error: existingError } = await admin
    .from("organization_members")
    .select("id")
    .eq("organization_id", params.organizationId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (existingError) {
    throw new Error(existingError.message);
  }

  if (existing?.id) {
    const { error: updateError } = await admin
      .from("organization_members")
      .update({
        role: "owner",
        status,
      })
      .eq("id", existing.id);

    if (updateError) {
      throw new Error(updateError.message);
    }
    return;
  }

  const { error } = await admin.rpc("assign_organization_owner", {
    p_organization_id: params.organizationId,
    p_user_id: params.userId,
    p_status: status,
  });

  if (error) {
    throw new Error(error.message);
  }
}

async function sendVerification(
  email: string,
  firstName: string,
  userId?: string
) {
  const emailVerificationEnabled = isEmailVerificationEnabled();
  if (emailVerificationEnabled) {
    await resendVerificationEmail(email, firstName, userId);
  }
  return {
    emailVerificationEnabled,
    verificationLink: null as string | null,
    requiresEmailConfirmation: emailVerificationEnabled,
  };
}

export async function registerIndependentAccount(params: {
  industryId: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  workEmail?: string;
  usLicenseNumber?: string;
  usLicenseState?: string;
  displayName?: string;
}): Promise<RegisterAccountResult> {
  await assertActiveIndustry(params.industryId);

  const displayName =
    params.displayName?.trim() ||
    `${params.firstName} ${params.lastName}`.trim() ||
    "My Organization";

  const org = await insertOrganization({
    industryId: params.industryId,
    name: displayName,
    workspaceType: "company",
    joinPolicy: "approval_required",
    onboardingStatus: "active",
    isActive: true,
    isDiscoverable: true,
  });

  const emailVerificationEnabled = isEmailVerificationEnabled();

  let user;
  try {
    user = await createAuthUser({
      email: params.email,
      password: params.password,
      firstName: params.firstName,
      lastName: params.lastName,
      phone: params.phone,
      workEmail: params.workEmail,
      usLicenseNumber: params.usLicenseNumber,
      usLicenseState: params.usLicenseState,
      organizationId: org.id,
      emailConfirm: !emailVerificationEnabled,
    });
  } catch (error) {
    await rollbackAuthSignup({ organizationId: org.id });
    throw error;
  }

  try {
    if (user?.id) {
      await elevateToOwner({
        userId: user.id,
        organizationId: org.id,
        status: emailVerificationEnabled ? "pending" : "active",
      });
      await createAdminClient()
        .from("organizations")
        .update({ created_by: user.id })
        .eq("id", org.id);

      if (!emailVerificationEnabled) {
        await activatePendingMembershipsForVerifiedUser({
          userId: user.id,
          userEmail: user.email ?? params.email,
        });
      }
    }

    const verification = await sendVerification(
      params.email,
      params.firstName,
      user?.id
    );

    return {
      user: user ? { id: user.id, email: user.email ?? null } : null,
      organizationId: org.id,
      organizationName: org.name,
      requiresEmailConfirmation: verification.requiresEmailConfirmation,
      emailVerificationEnabled: verification.emailVerificationEnabled,
      verificationLink: verification.verificationLink,
      path: "independent",
    };
  } catch (error) {
    await rollbackAuthSignup({
      userId: user?.id ?? null,
      organizationId: org.id,
    });
    throw error;
  }
}

export async function registerOrganizationRequestAccount(params: {
  industryId: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  workEmail?: string;
  usLicenseNumber?: string;
  usLicenseState?: string;
  organizationName: string;
  domain?: string;
  workspaceType: "company" | "team";
}): Promise<RegisterAccountResult & { requestId: string }> {
  await assertActiveIndustry(params.industryId);

  const requestedDomain = params.domain?.trim()
    ? extractEmailDomain(params.domain)
    : null;

  const org = await insertOrganization({
    industryId: params.industryId,
    name: params.organizationName,
    workspaceType: params.workspaceType,
    joinPolicy: "approval_required",
    onboardingStatus: "pending",
    isActive: false,
  });

  const emailVerificationEnabled = isEmailVerificationEnabled();

  let user;
  try {
    user = await createAuthUser({
      email: params.email,
      password: params.password,
      firstName: params.firstName,
      lastName: params.lastName,
      phone: params.phone,
      workEmail: params.workEmail,
      usLicenseNumber: params.usLicenseNumber,
      usLicenseState: params.usLicenseState,
      organizationId: org.id,
      emailConfirm: !emailVerificationEnabled,
    });
  } catch (error) {
    await rollbackAuthSignup({ organizationId: org.id });
    throw error;
  }

  try {
    if (user?.id) {
      await elevateToOwner({ userId: user.id, organizationId: org.id });
      await createAdminClient()
        .from("organizations")
        .update({ created_by: user.id })
        .eq("id", org.id);
    }

    const admin = createAdminClient();
    const { data: requestRow, error: requestError } = await admin
      .from("organization_requests")
      .insert({
        industry_id: params.industryId,
        requesting_user_id: user!.id,
        requested_name: params.organizationName.trim(),
        requested_domain: requestedDomain,
        requested_workspace_type: params.workspaceType,
        status: "pending",
        resulting_organization_id: org.id,
      })
      .select("id")
      .single();

    if (requestError || !requestRow) {
      throw new Error(
        requestError?.message ?? "Failed to create organization request"
      );
    }

    const verification = await sendVerification(
      params.email,
      params.firstName,
      user?.id
    );

    return {
      user: user ? { id: user.id, email: user.email ?? null } : null,
      organizationId: org.id,
      organizationName: org.name,
      requestId: requestRow.id as string,
      requiresEmailConfirmation: verification.requiresEmailConfirmation,
      emailVerificationEnabled: verification.emailVerificationEnabled,
      verificationLink: verification.verificationLink,
      path: "organization_request",
    };
  } catch (error) {
    await rollbackAuthSignup({
      userId: user?.id ?? null,
      organizationId: org.id,
    });
    throw error;
  }
}
