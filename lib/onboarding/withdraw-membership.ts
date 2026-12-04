import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrganizationMembership } from "@/lib/types/auth";

export async function withdrawPendingMembershipRequest(params?: {
  membershipId?: string;
}): Promise<OrganizationMembership> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    "withdraw_pending_membership_request",
    {
      p_membership_id: params?.membershipId ?? null,
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.id) {
    throw new Error("No pending join request found");
  }

  return row as OrganizationMembership;
}

export async function forceWithdrawPendingJoinRequestsForUser(
  userId: string
): Promise<number> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_members")
    .update({ status: "withdrawn" })
    .eq("user_id", userId)
    .eq("status", "pending")
    .eq("role", "member")
    .select("id");

  if (error) throw new Error(error.message);
  return data?.length ?? 0;
}
