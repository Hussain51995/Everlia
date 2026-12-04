import { createAdminClient } from "@/lib/supabase/admin";
import type { AppNotification } from "@/lib/types/auth";

export async function createNotification(params: {
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  organizationId?: string | null;
  data?: Record<string, unknown>;
}): Promise<AppNotification | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_user_notification", {
    p_user_id: params.userId,
    p_type: params.type,
    p_title: params.title,
    p_body: params.body ?? null,
    p_organization_id: params.organizationId ?? null,
    p_data: params.data ?? {},
  });

  if (error) {
    console.error("create_user_notification failed", error.message);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return (row as AppNotification | null) ?? null;
}

export async function notifyOrganizationAdminsOfJoinRequest(params: {
  organizationId: string;
  organizationName: string;
  requesterUserId: string;
  requesterName: string;
}): Promise<void> {
  const admin = createAdminClient();
  const { data: admins, error } = await admin
    .from("organization_members")
    .select("user_id, role, status")
    .eq("organization_id", params.organizationId)
    .eq("status", "active")
    .in("role", ["owner", "admin", "org_admin"]);

  if (error || !admins?.length) return;

  await Promise.all(
    admins.map((row) =>
      createNotification({
        userId: row.user_id as string,
        organizationId: params.organizationId,
        type: "join_request_received",
        title: "New join request",
        body: `${params.requesterName} requested to join ${params.organizationName}.`,
        data: {
          organizationId: params.organizationId,
          requesterUserId: params.requesterUserId,
        },
      })
    )
  );
}

export async function notifyJoinRequestResolved(params: {
  userId: string;
  organizationId: string;
  organizationName: string;
  approved: boolean;
}): Promise<void> {
  await createNotification({
    userId: params.userId,
    organizationId: params.organizationId,
    type: params.approved ? "join_request_approved" : "join_request_rejected",
    title: params.approved
      ? "Join request approved"
      : "Join request rejected",
    body: params.approved
      ? `You are now a member of ${params.organizationName}.`
      : `Your request to join ${params.organizationName} was declined.`,
    data: {
      organizationId: params.organizationId,
      status: params.approved ? "approved" : "rejected",
    },
  });
}
