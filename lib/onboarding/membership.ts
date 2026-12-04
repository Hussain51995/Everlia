import { createAdminClient } from "@/lib/supabase/admin";
import {
  assertInvitationForUser,
  markInvitationRedeemed,
} from "@/lib/onboarding/invitations";
import { resolveJoinMembershipIntent } from "@/lib/onboarding/join-policy";
import {
  OrganizationAssociationError,
  assertUserCanAcquireOrganization,
  isOrganizationAssociationError,
} from "@/lib/onboarding/membership-guard";
import { notifyOrganizationAdminsOfJoinRequest } from "@/lib/notifications/create";
import type {
  Organization,
  OrganizationJoinPolicy,
  OrganizationMembership,
  OrganizationOnboardingStatus,
  OrganizationWorkspaceType,
  MembershipStatus,
} from "@/lib/types/auth";
import type {
  MembershipActivation,
  RequestMembershipResult,
} from "@/lib/types/onboarding";

export type OrganizationForJoin = Organization & {
  join_policy: OrganizationJoinPolicy;
  workspace_type?: OrganizationWorkspaceType;
  onboarding_status?: OrganizationOnboardingStatus;
};

export async function loadOrganizationForJoin(
  organizationId: string
): Promise<OrganizationForJoin> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organizations")
    .select(
      `
      id,
      name,
      slug,
      industry_id,
      is_active,
      join_policy,
      workspace_type,
      onboarding_status,
      industries ( id, is_active )
    `
    )
    .eq("id", organizationId)
    .maybeSingle();

  if (error) throw new Error(error.message);

  const industry = Array.isArray(data?.industries)
    ? data?.industries[0]
    : data?.industries;

  if (
    !data ||
    !data.is_active ||
    data.onboarding_status !== "active" ||
    !industry ||
    industry.is_active !== true
  ) {
    throw new Error("Selected organization is invalid or inactive");
  }

  return {
    id: data.id as string,
    name: data.name as string,
    slug: data.slug as string,
    industry_id: data.industry_id as string,
    is_active: data.is_active as boolean,
    join_policy: data.join_policy as OrganizationJoinPolicy,
    workspace_type: data.workspace_type as OrganizationWorkspaceType | undefined,
    onboarding_status:
      data.onboarding_status as OrganizationOnboardingStatus | undefined,
  };
}

async function userHasVerifiedEmail(userId: string): Promise<{
  verified: boolean;
  email: string | null;
}> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) {
    throw new Error(error?.message ?? "User not found");
  }
  const email = data.user.email?.toLowerCase() ?? null;
  const verified = Boolean(data.user.email_confirmed_at);
  return { verified, email };
}

async function claimMembership(params: {
  userId: string;
  organizationId: string;
  status: Extract<MembershipStatus, "pending" | "active">;
}): Promise<{
  membership: OrganizationMembership;
  alreadyMember: boolean;
  created: boolean;
}> {
  const admin = createAdminClient();

  const { data, error } = await admin.rpc("claim_organization_membership", {
    p_user_id: params.userId,
    p_organization_id: params.organizationId,
    p_status: params.status,
    p_role: "member",
  });

  if (error) {
    if (isOrganizationAssociationError(error)) {
      throw new OrganizationAssociationError();
    }
    return upsertMembershipFallback(params);
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | OrganizationMembership
    | null;
  if (!row?.id) {
    throw new Error("Failed to claim organization membership");
  }

  return {
    membership: row,
    alreadyMember: row.status === "active",
    created: row.status === params.status,
  };
}

async function upsertMembershipFallback(params: {
  userId: string;
  organizationId: string;
  status: Extract<MembershipStatus, "pending" | "active">;
}): Promise<{
  membership: OrganizationMembership;
  alreadyMember: boolean;
  created: boolean;
}> {
  await assertUserCanAcquireOrganization({
    userId: params.userId,
    organizationId: params.organizationId,
  });

  const admin = createAdminClient();

  const { data: existing, error: existingError } = await admin
    .from("organization_members")
    .select("id, organization_id, user_id, role, status")
    .eq("organization_id", params.organizationId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);

  if (existing) {
    const current = existing as OrganizationMembership;
    if (current.status === "active") {
      return { membership: current, alreadyMember: true, created: false };
    }

    if (current.status === "pending" && params.status === "active") {
      const { data, error } = await admin
        .from("organization_members")
        .update({ status: "active" })
        .eq("id", current.id)
        .select("id, organization_id, user_id, role, status")
        .single();
      if (error || !data) {
        throw new Error(error?.message ?? "Failed to activate membership");
      }
      return {
        membership: data as OrganizationMembership,
        alreadyMember: false,
        created: false,
      };
    }

    return { membership: current, alreadyMember: true, created: false };
  }

  const { data, error } = await admin
    .from("organization_members")
    .insert({
      organization_id: params.organizationId,
      user_id: params.userId,
      role: "member",
      status: params.status,
    })
    .select("id, organization_id, user_id, role, status")
    .single();

  if (error || !data) {
    if (isOrganizationAssociationError(error)) {
      throw new OrganizationAssociationError();
    }
    throw new Error(error?.message ?? "Failed to create membership");
  }

  return {
    membership: data as OrganizationMembership,
    alreadyMember: false,
    created: true,
  };
}

function resultFromMembership(params: {
  activation: MembershipActivation;
  organization: OrganizationForJoin;
  membership: OrganizationMembership | null;
  message: string;
}): RequestMembershipResult {
  return {
    activation: params.activation,
    organizationId: params.organization.id,
    organizationName: params.organization.name,
    membershipId: params.membership?.id ?? null,
    membershipStatus:
      (params.membership?.status as RequestMembershipResult["membershipStatus"]) ??
      null,
    message: params.message,
  };
}

export async function requestOrganizationMembership(params: {
  userId: string;
  organizationId: string;
  invitationToken?: string;
}): Promise<RequestMembershipResult> {
  const organization = await loadOrganizationForJoin(params.organizationId);
  const { verified, email } = await userHasVerifiedEmail(params.userId);
  const policy = organization.join_policy;

  if (!verified) {
    return resultFromMembership({
      activation: "email_unverified",
      organization,
      membership: null,
      message: "Verify your email address before requesting to join an organization",
    });
  }

  let invitationUsed:
    | Awaited<ReturnType<typeof assertInvitationForUser>>
    | null = null;

  if (params.invitationToken) {
    invitationUsed = await assertInvitationForUser({
      token: params.invitationToken,
      userId: params.userId,
      userEmail: email,
      organizationId: params.organizationId,
    });
  }

  try {
    const existingAssociation = await assertUserCanAcquireOrganization({
      userId: params.userId,
      organizationId: organization.id,
    });

    if (
      existingAssociation &&
      existingAssociation.organization_id === organization.id &&
      existingAssociation.status === "active"
    ) {
      return resultFromMembership({
        activation: "already_member",
        organization,
        membership: existingAssociation as OrganizationMembership,
        message: `You are already a member of ${organization.name}`,
      });
    }
  } catch (error) {
    if (error instanceof OrganizationAssociationError) {
      return resultFromMembership({
        activation: "already_has_organization",
        organization,
        membership: null,
        message: error.message,
      });
    }
    throw error;
  }

  const intent = resolveJoinMembershipIntent({
    policy,
    hasInvitation: Boolean(invitationUsed),
    organizationName: organization.name,
  });

  if (intent.kind === "blocked") {
    return resultFromMembership({
      activation: intent.activation,
      organization,
      membership: null,
      message: intent.message,
    });
  }

  try {
    if (intent.requiresVerifiedEmailForActive && !verified) {
      const pending = await claimMembership({
        userId: params.userId,
        organizationId: organization.id,
        status: "pending",
      });
      if (invitationUsed) {
        await markInvitationRedeemed({
          invitationId: invitationUsed.invitation.id,
          userId: params.userId,
        });
      }
      return resultFromMembership({
        activation: intent.activationIfUnverified,
        organization,
        membership: pending.membership,
        message:
          "Membership is pending until you verify your email address",
      });
    }

    const targetStatus = intent.targetStatus;
    const upserted = await claimMembership({
      userId: params.userId,
      organizationId: organization.id,
      status: targetStatus,
    });

    if (invitationUsed) {
      await markInvitationRedeemed({
        invitationId: invitationUsed.invitation.id,
        userId: params.userId,
      });
    }

    if (upserted.alreadyMember && upserted.membership.status === "active") {
      return resultFromMembership({
        activation: "already_member",
        organization,
        membership: upserted.membership,
        message: `You are already a member of ${organization.name}`,
      });
    }

    if (targetStatus === "pending") {
      if (upserted.created || upserted.membership.status === "pending") {
        const admin = createAdminClient();
        const { data: profile } = await admin
          .from("profiles")
          .select("first_name, last_name")
          .eq("id", params.userId)
          .maybeSingle();
        const requesterName =
          [profile?.first_name, profile?.last_name]
            .filter(Boolean)
            .join(" ")
            .trim() ||
          email ||
          "A user";
        await notifyOrganizationAdminsOfJoinRequest({
          organizationId: organization.id,
          organizationName: organization.name,
          requesterUserId: params.userId,
          requesterName,
        });
      }
      return resultFromMembership({
        activation: "pending",
        organization,
        membership: upserted.membership,
        message: intent.pendingMessage,
      });
    }

    return resultFromMembership({
      activation: "active",
      organization,
      membership: upserted.membership,
      message: intent.activeMessage(organization.name),
    });
  } catch (error) {
    if (error instanceof OrganizationAssociationError) {
      return resultFromMembership({
        activation: "already_has_organization",
        organization,
        membership: null,
        message: error.message,
      });
    }
    throw error;
  }
}
