import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { getSessionPayload } from "@/lib/auth/session";
import { isOrganizationAssociationError } from "@/lib/onboarding/membership-guard";
import {
  checkRateLimit,
  getClientIp,
} from "@/lib/onboarding/rate-limit";
import { searchDiscoverableOrganizations } from "@/lib/onboarding/organization-search";
import { firstZodError } from "@/lib/validations/errors";
import { z } from "zod";

const querySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  offset: z.coerce.number().int().min(0).max(5000).optional().default(0),
});

export async function GET(request: Request) {
  try {
    const session = await getSessionPayload();
    if (!session) return unauthorizedError();

    if (session.isPlatformAdmin) {
      return apiError(
        {
          code: "PLATFORM_ADMIN_FORBIDDEN",
          message: "Platform admins manage organizations from the admin console",
        },
        403
      );
    }

    if (!session.emailVerified) {
      return apiError(
        {
          code: "EMAIL_UNVERIFIED",
          message: "Verify your email before searching for organizations",
        },
        403
      );
    }

    if (session.membership || session.activeOrganizationId) {
      return apiError(
        {
          code: "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION",
          message: "You already belong to an organization",
        },
        403
      );
    }

    if (session.pendingMembership) {
      return apiError(
        {
          code: "PENDING_JOIN_REQUEST_EXISTS",
          message:
            "You already have a pending join request. Withdraw it before searching for another organization.",
        },
        403
      );
    }

    const url = new URL(request.url);
    const parsed = querySchema.safeParse({
      q: url.searchParams.get("q") ?? "",
      limit: url.searchParams.get("limit") ?? "20",
      offset: url.searchParams.get("offset") ?? "0",
    });
    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid search"));
    }

    const limit = checkRateLimit({
      key: `org-search:${getClientIp(request)}:${session.user.id}`,
      limit: 60,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.allowed) {
      return apiError(
        { code: "RATE_LIMITED", message: "Too many search requests." },
        429,
        { headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const result = await searchDiscoverableOrganizations({
      query: parsed.data.q,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    return apiSuccess(result);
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
            : "Failed to search organizations",
      },
      500
    );
  }
}
