import {
  apiError,
  apiSuccess,
  unauthorizedError,
  validationError,
} from "@/lib/api/response";
import { getAuthenticatedUser } from "@/lib/auth/platform-admin";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";
import { z } from "zod";

const schema = z.object({
  notificationIds: z.array(uuidSchema).max(50).optional(),
  all: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();

    const body = await request.json().catch(() => ({}));
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return validationError(firstZodError(parsed.error, "Invalid request"));
    }

    const supabase = createClient();
    const now = new Date().toISOString();

    let query = supabase
      .from("notifications")
      .update({ read_at: now })
      .eq("user_id", user.id)
      .is("read_at", null);

    if (!parsed.data.all) {
      const ids = parsed.data.notificationIds ?? [];
      if (ids.length === 0) {
        return validationError("Provide notificationIds or all=true");
      }
      query = query.in("id", ids);
    }

    const { error } = await query;
    if (error) {
      return apiError(
        { code: "NOTIFICATIONS_ERROR", message: error.message },
        500
      );
    }

    return apiSuccess({ marked: true });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error
            ? error.message
            : "Failed to mark notifications read",
      },
      500
    );
  }
}
