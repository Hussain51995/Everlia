import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { setActiveOrganizationCookie } from "@/lib/auth/active-organization";
import {
  getAuthenticatedUser,
  isPlatformAdmin,
} from "@/lib/auth/platform-admin";
import { setProfileSignupFields } from "@/lib/auth/profile-signup-fields";
import { getSessionPayload } from "@/lib/auth/session";
import { provisionIndependentWorkspace } from "@/lib/onboarding/independent";
import { isOrganizationAssociationError } from "@/lib/onboarding/membership-guard";
import { forceWithdrawPendingJoinRequestsForUser } from "@/lib/onboarding/withdraw-membership";
import {
  checkRateLimit,
  getClientIp,
} from "@/lib/onboarding/rate-limit";
import { provisionIndependentSchema } from "@/lib/validations/onboarding";
import { firstZodError } from "@/lib/validations/errors";
import { z } from "zod";

const schema = provisionIndependentSchema.and(
  z.object({
    withdrawPendingRequest: z.boolean().optional(),
  })
);

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) {
      return unauthorizedError();
    }

    if (await isPlatformAdmin(user.id)) {
      return apiError(
        {
          code: "PLATFORM_ADMIN_FORBIDDEN",
          message:
            "Platform admins do not use independent member workspaces",
        },
        403
      );
    }

    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return validationError(
        firstZodError(parsed.error, "Invalid independent workspace request")
      );
    }

    const limit = checkRateLimit({
      key: `onboarding:independent:${getClientIp(request)}:${user.id}`,
      limit: 5,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.allowed) {
      return apiError(
        {
          code: "RATE_LIMITED",
          message: "Too many workspace provisioning attempts.",
        },
        429,
        { headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const existingSession = await getSessionPayload();
    if (existingSession?.pendingMembership) {
      if (!parsed.data.withdrawPendingRequest) {
        return apiError(
          {
            code: "PENDING_JOIN_REQUEST_EXISTS",
            message:
              "You have a pending join request. Confirm withdrawal to create your own organization instead.",
          },
          409
        );
      }
      await forceWithdrawPendingJoinRequestsForUser(user.id);
    }

    const result = await provisionIndependentWorkspace({
      userId: user.id,
      industryId: parsed.data.industryId,
      displayName: parsed.data.displayName || undefined,
    });

    await setProfileSignupFields(user.id, {
      workEmail: parsed.data.workEmail,
      usLicenseNumber: parsed.data.usLicenseNumber,
      usLicenseState: parsed.data.usLicenseState,
    });

    setActiveOrganizationCookie(result.organizationId);
    const session = await getSessionPayload();

    return apiSuccess({ ...result, session });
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
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error
            ? error.message
            : "Failed to provision independent workspace",
      },
      500
    );
  }
}
