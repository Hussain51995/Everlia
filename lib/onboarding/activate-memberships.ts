import { createAdminClient } from "@/lib/supabase/admin";
import { isOrganizationAssociationError } from "@/lib/onboarding/membership-guard";
import type { OrganizationJoinPolicy } from "@/lib/types/auth";

export type ActivatedMembership = {
  organizationId: string;
  membershipId: string;
  activated: boolean;
  reason: string;
};

export async function activatePendingMembershipsForVerifiedUser(params: {
  userId: string;
  userEmail: string | null;
}): Promise<ActivatedMembership[]> {
  const admin = createAdminClient();

  const { data: pendingRows, error } = await admin
    .from("organization_members")
    .select(
      `
      id,
      organization_id,
      role,
      status,
      organization:organizations (
        id,
        join_policy,
        is_active,
        onboarding_status,
        created_by
      )
    `
    )
    .eq("user_id", params.userId)
    .eq("status", "pending");

  if (error) {
    throw new Error(error.message);
  }

  const results: ActivatedMembership[] = [];

  for (const row of pendingRows ?? []) {
    const orgRaw = row.organization;
    const org = Array.isArray(orgRaw) ? orgRaw[0] : orgRaw;
    if (!org || !org.is_active || org.onboarding_status !== "active") {
      results.push({
        organizationId: row.organization_id as string,
        membershipId: row.id as string,
        activated: false,
        reason: "organization_inactive",
      });
      continue;
    }

    let isCreatorOwner =
      row.role === "owner" || org.created_by === params.userId;

    if (!isCreatorOwner) {
      const { count: ownerCount, error: ownerCountError } = await admin
        .from("organization_members")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", row.organization_id)
        .eq("role", "owner")
        .in("status", ["active", "pending", "suspended", "inactive"]);

      if (ownerCountError) {
        throw new Error(ownerCountError.message);
      }
      if ((ownerCount ?? 0) === 0) {
        isCreatorOwner = true;
      }
    }

    const rawPolicy = org.join_policy as OrganizationJoinPolicy;
    const policy =
      rawPolicy === "verified_domain" ? "approval_required" : rawPolicy;

    if (policy === "approval_required" && !isCreatorOwner) {
      results.push({
        organizationId: row.organization_id as string,
        membershipId: row.id as string,
        activated: false,
        reason: "awaiting_admin_approval",
      });
      continue;
    }

    const patch: { status: "active"; role?: "owner" } = { status: "active" };
    if (isCreatorOwner && row.role !== "owner") {
      patch.role = "owner";
    }

    const { error: updateError } = await admin
      .from("organization_members")
      .update(patch)
      .eq("id", row.id)
      .eq("status", "pending");

    if (updateError) {
      if (isOrganizationAssociationError(updateError)) {
        results.push({
          organizationId: row.organization_id as string,
          membershipId: row.id as string,
          activated: false,
          reason: "already_has_organization",
        });
        continue;
      }
      throw new Error(updateError.message);
    }

    if (isCreatorOwner && !org.created_by) {
      await admin
        .from("organizations")
        .update({ created_by: params.userId })
        .eq("id", row.organization_id)
        .is("created_by", null);
    }

    results.push({
      organizationId: row.organization_id as string,
      membershipId: row.id as string,
      activated: true,
      reason: isCreatorOwner ? "creator_owner_activated" : "verified_identity",
    });
  }

  return results;
}
