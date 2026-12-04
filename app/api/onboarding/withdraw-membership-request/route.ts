import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import {
  getAuthenticatedUser,
  isPlatformAdmin,
} from "@/lib/auth/platform-admin";
import { getSessionPayload } from "@/lib/auth/session";
import { withdrawPendingMembershipRequest } from "@/lib/onboarding/withdraw-membership";
import { uuidSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";
import { z } from "zod";

const schema = z.object({
  membershipId: uuidSchema.optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();
    if (await isPlatformAdmin(user.id)) {
      return apiError(
        {
          code: "PLATFORM_ADMIN_FORBIDDEN",
          message: "Platform admins do not submit member join requests",
        },
        403
      );
    }

    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid request"));
    }

    const membership = await withdrawPendingMembershipRequest({
      membershipId: parsed.data.membershipId,
    });

    const session = await getSessionPayload();
    return apiSuccess({
      membership,
      status: "withdrawn",
      session,
    });
  } catch (error) {
    return apiError(
      {
        code: "WITHDRAW_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "Failed to withdraw join request",
      },
      400
    );
  }
}
