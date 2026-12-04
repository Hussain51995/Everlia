import {
  apiError,
  apiSuccess,
  validationError,
} from "@/lib/api/response";
import { searchJoinableOrganizationsForSignup } from "@/lib/onboarding/discover-search";
import { normalizeEmailAddress } from "@/lib/onboarding/normalize-email";
import {
  checkRateLimit,
  getClientIp,
  hashRateLimitIdentity,
} from "@/lib/onboarding/rate-limit";
import { discoverSearchSchema } from "@/lib/validations/onboarding";
import { firstZodError } from "@/lib/validations/errors";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = discoverSearchSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(
        firstZodError(parsed.error, "Invalid organization search")
      );
    }

    const email =
      normalizeEmailAddress(parsed.data.email) ??
      parsed.data.email.trim().toLowerCase();
    const ip = getClientIp(request);
    const emailHash = await hashRateLimitIdentity(email);
    const limit = checkRateLimit({
      key: `onboarding:discover-search:${ip}:${emailHash}`,
      limit: 40,
      windowMs: 15 * 60 * 1000,
    });

    if (!limit.allowed) {
      return apiError(
        {
          code: "RATE_LIMITED",
          message: "Too many search attempts. Please try again later.",
        },
        429,
        { headers: { "Retry-After": String(limit.retryAfterSeconds) } }
      );
    }

    const admin = createAdminClient();
    const { data: industry, error: industryError } = await admin
      .from("industries")
      .select("id")
      .eq("id", parsed.data.industryId)
      .eq("is_active", true)
      .maybeSingle();

    if (industryError) {
      return apiError({ code: "SERVER_ERROR", message: industryError.message }, 500);
    }
    if (!industry) {
      return apiError(
        { code: "INVALID_INDUSTRY", message: "Selected industry is invalid or inactive" },
        400
      );
    }

    const result = await searchJoinableOrganizationsForSignup({
      industryId: parsed.data.industryId,
      query: parsed.data.q || undefined,
      limit: parsed.data.limit,
      offset: parsed.data.offset,
    });

    return apiSuccess(result);
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Organization search failed",
      },
      500
    );
  }
}
