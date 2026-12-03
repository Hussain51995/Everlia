import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { getAuthenticatedUser } from "@/lib/auth/platform-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { revokeOrganizationInvitation } from "@/lib/onboarding/invitations";
import { uuidSchema } from "@/lib/validations/auth";

type RouteContext = { params: { id: string; invitationId: string } };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();

    const orgParsed = uuidSchema.safeParse(context.params.id);
    const inviteParsed = uuidSchema.safeParse(context.params.invitationId);
    if (!orgParsed.success || !inviteParsed.success) {
      return validationError("Invalid organization or invitation id");
    }

    const admin = createAdminClient();
    const { data: membership } = await admin
      .from("organization_members")
      .select("role, status")
      .eq("organization_id", orgParsed.data)
      .eq("user_id", user.id)
      .eq("status", "active")
      .maybeSingle();

    const role = membership?.role;
    const allowed =
      role === "owner" || role === "admin" || role === "org_admin";
    if (!allowed) {
      const { data: platform } = await admin
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!platform) {
        return apiError({ code: "FORBIDDEN", message: "Forbidden" }, 403);
      }
    }

    const invitation = await revokeOrganizationInvitation({
      invitationId: inviteParsed.data,
      organizationId: orgParsed.data,
    });

    return apiSuccess({ invitation });
  } catch (error) {
    return apiError(
      {
        code: "REVOKE_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "Failed to revoke invitation",
      },
      400
    );
  }
}
