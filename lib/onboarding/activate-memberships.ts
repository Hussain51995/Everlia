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
      status,
      organization:organizations (
        id,
        join_policy,
        is_active,
        onboarding_status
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

    const rawPolicy = org.join_policy as OrganizationJoinPolicy;
    const policy =
      rawPolicy === "verified_domain" ? "approval_required" : rawPolicy;

    if (policy === "approval_required") {
      results.push({
        organizationId: row.organization_id as string,
        membershipId: row.id as string,
        activated: false,
        reason: "awaiting_admin_approval",
      });
      continue;
    }

    const { error: updateError } = await admin
      .from("organization_members")
      .update({ status: "active" })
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

    results.push({
      organizationId: row.organization_id as string,
      membershipId: row.id as string,
      activated: true,
      reason: "verified_identity",
    });
  }

  return results;
}
