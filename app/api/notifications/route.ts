import {
  apiError,
  apiSuccess,
  unauthorizedError,
} from "@/lib/api/response";
import { getAuthenticatedUser } from "@/lib/auth/platform-admin";
import { createClient } from "@/lib/supabase/server";
import type { AppNotification } from "@/lib/types/auth";

export async function GET() {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return unauthorizedError();

    const supabase = createClient();
    const { data, error } = await supabase
      .from("notifications")
      .select(
        "id, user_id, organization_id, type, title, body, data, read_at, created_at"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      return apiError(
        { code: "NOTIFICATIONS_ERROR", message: error.message },
        500
      );
    }

    const notifications = (data as AppNotification[] | null) ?? [];
    const unreadCount = notifications.filter((n) => !n.read_at).length;

    return apiSuccess({ notifications, unreadCount });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error
            ? error.message
            : "Failed to load notifications",
      },
      500
    );
  }
}
