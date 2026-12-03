import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { getAuthenticatedUser } from "@/lib/auth/platform-admin";
import { isOrganizationAssociationError } from "@/lib/onboarding/membership-guard";
import { approvePendingMembership } from "@/lib/onboarding/membership-moderation";
import { uuidSchema } from "@/lib/validations/auth";

type RouteContext = { params: { id: string; memberId: string } };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();

    const orgParsed = uuidSchema.safeParse(context.params.id);
    const memberParsed = uuidSchema.safeParse(context.params.memberId);
    if (!orgParsed.success || !memberParsed.success) {
      return validationError("Invalid organization or membership id");
    }

    const membership = await approvePendingMembership({
      organizationId: orgParsed.data,
      membershipId: memberParsed.data,
      actorUserId: user.id,
    });

    return apiSuccess({ membership });
  } catch (error) {
    if (isOrganizationAssociationError(error)) {
      return apiError(
        {
          code: "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION",
          message: error.message,
        },
        403
      );
    }
    const message =
      error instanceof Error ? error.message : "Failed to approve membership";
    const status = message === "Forbidden" ? 403 : 400;
    return apiError(
      {
        code: status === 403 ? "FORBIDDEN" : "APPROVE_FAILED",
        message,
      },
      status
    );
  }
}
