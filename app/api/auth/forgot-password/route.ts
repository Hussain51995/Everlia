import {
  apiError,
  apiSuccess,
  validationError,
} from "@/lib/api/response";
import { generatePasswordResetLink } from "@/lib/auth/email-verification";
import { isEmailVerificationEnabled } from "@/lib/auth/config";
import { sendPasswordResetEmail } from "@/lib/email/send";
import {
  checkRateLimit,
  getClientIp,
  hashRateLimitIdentity,
} from "@/lib/onboarding/rate-limit";
import { forgotPasswordSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";

const FORGOT_PASSWORD_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = forgotPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid email"));
    }

    const email = parsed.data.email.trim().toLowerCase();
    const ip = getClientIp(request);
    const emailHash = await hashRateLimitIdentity(email);

    const ipLimit = checkRateLimit({
      key: `auth:forgot-password:ip:${ip}`,
      limit: 10,
      windowMs: FORGOT_PASSWORD_WINDOW_MS,
    });
    if (!ipLimit.allowed) {
      return apiError(
        {
          code: "RATE_LIMITED",
          message: "Too many reset requests. Please try again later.",
        },
        429,
        { headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } }
      );
    }

    const emailLimit = checkRateLimit({
      key: `auth:forgot-password:email:${emailHash}`,
      limit: 5,
      windowMs: FORGOT_PASSWORD_WINDOW_MS,
    });
    if (!emailLimit.allowed) {
      return apiError(
        {
          code: "RATE_LIMITED",
          message: "Too many reset requests for this email. Please try again later.",
        },
        429,
        { headers: { "Retry-After": String(emailLimit.retryAfterSeconds) } }
      );
    }

    const resetUrl = await generatePasswordResetLink(email);

    if (!resetUrl) {
      return apiSuccess({ sent: true, resetLink: null });
    }

    if (isEmailVerificationEnabled()) {
      await sendPasswordResetEmail({
        to: email,
        resetUrl,
      });
      return apiSuccess({ sent: true, resetLink: null });
    }

    return apiSuccess({ sent: false, resetLink: resetUrl });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error
            ? error.message
            : "Failed to send reset email",
      },
      500
    );
  }
}
