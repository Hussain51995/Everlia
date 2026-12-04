import { createAdminClient } from "@/lib/supabase/admin";
import type { SessionPayload } from "@/lib/types/auth";

export function isOrgAdminRole(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "org_admin";
}

export function sessionIsOrgAdmin(
  session: SessionPayload,
  organizationId: string
): boolean {
  const membership = session.memberships.find(
    (m) => m.organization_id === organizationId && m.status === "active"
  );
  return isOrgAdminRole(membership?.role);
}

export async function assertCampaignLifecycleAdmin(params: {
  organizationId: string;
  actorUserId: string;
  campaignId?: string;
}): Promise<void> {
  const admin = createAdminClient();

  const { data: membership, error: membershipError } = await admin
    .from("organization_members")
    .select("id, role, status")
    .eq("organization_id", params.organizationId)
    .eq("user_id", params.actorUserId)
    .eq("status", "active")
    .maybeSingle();

  if (membershipError) throw new Error(membershipError.message);
  if (!membership) {
    throw new Error("Active organization membership is required");
  }

  if (!params.campaignId) {
    throw new Error("Campaign ownership is required for lifecycle actions");
  }

  const { data: campaign, error: campaignError } = await admin
    .from("campaigns")
    .select("id, created_by, organization_id")
    .eq("id", params.campaignId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (campaignError) throw new Error(campaignError.message);
  if (!campaign || campaign.created_by !== params.actorUserId) {
    throw new Error("Only the campaign owner can manage this campaign lifecycle");
  }
}
