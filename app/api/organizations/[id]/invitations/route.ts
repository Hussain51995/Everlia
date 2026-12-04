import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { getAuthenticatedUser } from "@/lib/auth/platform-admin";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createOrganizationInvitation,
  listOrganizationInvitations,
} from "@/lib/onboarding/invitations";
import { uuidSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";
import { z } from "zod";

type RouteContext = { params: { id: string } };

async function assertOrgAdmin(organizationId: string, userId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("organization_members")
    .select("role, status")
    .eq("organization_id", organizationId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(error.message);
  const role = data?.role;
  if (role !== "owner" && role !== "admin" && role !== "org_admin") {
    const { data: platform } = await admin
      .from("platform_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (!platform) throw new Error("Forbidden");
  }
}

const createSchema = z.object({
  email: z.string().trim().email().optional().or(z.literal("")),
  expiresInHours: z.number().int().min(1).max(720).optional(),
});

export async function GET(_request: Request, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();

    const orgParsed = uuidSchema.safeParse(context.params.id);
    if (!orgParsed.success) return validationError("Invalid organization id");

    await assertOrgAdmin(orgParsed.data, user.id);
    const invitations = await listOrganizationInvitations({
      organizationId: orgParsed.data,
    });
    return apiSuccess({ invitations });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to list invitations";
    const status = message === "Forbidden" ? 403 : 400;
    return apiError(
      { code: status === 403 ? "FORBIDDEN" : "LIST_FAILED", message },
      status
    );
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();

    const orgParsed = uuidSchema.safeParse(context.params.id);
    if (!orgParsed.success) return validationError("Invalid organization id");

    await assertOrgAdmin(orgParsed.data, user.id);

    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid invitation"));
    }

    const invitation = await createOrganizationInvitation({
      organizationId: orgParsed.data,
      createdBy: user.id,
      email: parsed.data.email || undefined,
      expiresInHours: parsed.data.expiresInHours,
    });

    return apiSuccess({ invitation });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to create invitation";
    const status = message === "Forbidden" ? 403 : 400;
    return apiError(
      { code: status === 403 ? "FORBIDDEN" : "CREATE_FAILED", message },
      status
    );
  }
}
