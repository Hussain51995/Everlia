import { createAdminClient } from "@/lib/supabase/admin";
import {
  OrganizationAssociationError,
  findUserOrganizationAssociation,
  isOrganizationAssociationError,
} from "@/lib/onboarding/membership-guard";
import {
  notifyJoinRequestResolved,
} from "@/lib/notifications/create";
import type { OrganizationMembership } from "@/lib/types/auth";

async function assertOrgAdmin(params: {
  organizationId: string;
  actorUserId: string;
}) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_members")
    .select("id, role, status")
    .eq("organization_id", params.organizationId)
    .eq("user_id", params.actorUserId)
    .eq("status", "active")
    .maybeSingle();

  if (error) throw new Error(error.message);

  const role = data?.role;
  const allowed =
    role === "owner" || role === "admin" || role === "org_admin";

  if (!allowed) {
    const { data: platform } = await admin
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", params.actorUserId)
      .maybeSingle();
    if (!platform) {
      throw new Error("Forbidden");
    }
  }
}

export async function listPendingMemberships(params: {
  organizationId: string;
  actorUserId: string;
}) {
  await assertOrgAdmin(params);
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("organization_members")
    .select(
      `
      id,
      organization_id,
      user_id,
      role,
      status,
      created_at,
      profile:profiles!organization_members_user_id_fkey (
        first_name,
        last_name
      )
    `
    )
    .eq("organization_id", params.organizationId)
    .eq("status", "pending")
    .eq("role", "member")
    .order("created_at", { ascending: true });

  if (error) {
    const fallback = await admin
      .from("organization_members")
      .select("id, organization_id, user_id, role, status, created_at")
      .eq("organization_id", params.organizationId)
      .eq("status", "pending")
      .eq("role", "member")
      .order("created_at", { ascending: true });
    if (fallback.error) throw new Error(fallback.error.message);
    return fallback.data ?? [];
  }

  return data ?? [];
}

export async function approvePendingMembership(params: {
  organizationId: string;
  membershipId: string;
  actorUserId: string;
}): Promise<OrganizationMembership> {
  await assertOrgAdmin(params);
  const admin = createAdminClient();

  const { data: before } = await admin
    .from("organization_members")
    .select("id, organization_id, user_id, role, status")
    .eq("id", params.membershipId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (!before) throw new Error("Membership not found");
  if (before.status === "active") {
    return before as OrganizationMembership;
  }

  const conflicting = await findUserOrganizationAssociation(
    before.user_id as string,
    { excludeOrganizationId: params.organizationId }
  );
  if (conflicting) {
    throw new OrganizationAssociationError(
      "This user already belongs to another organization; the join request cannot be approved"
    );
  }

  const { data, error } = await admin.rpc(
    "approve_pending_membership_request",
    {
      p_membership_id: params.membershipId,
      p_organization_id: params.organizationId,
      p_actor_user_id: params.actorUserId,
    }
  );

  if (error) {
    if (isOrganizationAssociationError(error)) {
      throw new OrganizationAssociationError(
        "This user already belongs to another organization; the join request cannot be approved"
      );
    }
    const { data: updated, error: updateError } = await admin
      .from("organization_members")
      .update({ status: "active", role: "member" })
      .eq("id", params.membershipId)
      .eq("organization_id", params.organizationId)
      .eq("status", "pending")
      .select("id, organization_id, user_id, role, status")
      .single();
    if (updateError || !updated) {
      throw new Error(updateError?.message ?? error.message);
    }
    await notifyApproval(updated as OrganizationMembership, params.organizationId);
    return updated as OrganizationMembership;
  }

  const row = (Array.isArray(data) ? data[0] : data) as OrganizationMembership;
  await notifyApproval(row, params.organizationId);
  return row;
}

async function notifyApproval(
  membership: OrganizationMembership,
  organizationId: string
) {
  const admin = createAdminClient();
  const { data: org } = await admin
    .from("organizations")
    .select("name")
    .eq("id", organizationId)
    .maybeSingle();

  await notifyJoinRequestResolved({
    userId: membership.user_id,
    organizationId,
    organizationName: (org?.name as string) ?? "the organization",
    approved: true,
  });
}

export async function rejectPendingMembership(params: {
  organizationId: string;
  membershipId: string;
  actorUserId: string;
}): Promise<OrganizationMembership> {
  await assertOrgAdmin(params);
  const admin = createAdminClient();

  const { data: row, error } = await admin
    .from("organization_members")
    .select("id, organization_id, user_id, role, status")
    .eq("id", params.membershipId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!row) throw new Error("Membership not found");

  if (row.status === "rejected" || row.status === "withdrawn") {
    return row as OrganizationMembership;
  }

  if (row.status !== "pending") {
    throw new Error("Only pending memberships can be rejected");
  }

  if (row.role === "owner") {
    throw new Error("Cannot reject an organization owner membership");
  }

  const { data, error: updateError } = await admin
    .from("organization_members")
    .update({ status: "rejected" })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id, organization_id, user_id, role, status")
    .single();

  if (updateError || !data) {
    throw new Error(updateError?.message ?? "Failed to reject membership");
  }

  const { data: org } = await admin
    .from("organizations")
    .select("name")
    .eq("id", params.organizationId)
    .maybeSingle();

  await notifyJoinRequestResolved({
    userId: data.user_id as string,
    organizationId: params.organizationId,
    organizationName: (org?.name as string) ?? "the organization",
    approved: false,
  });

  return data as OrganizationMembership;
}
