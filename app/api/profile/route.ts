import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { apiError, apiSuccess, unauthorizedError } from "@/lib/api/response";
import { getSessionPayload } from "@/lib/auth/session";
import type { Profile } from "@/lib/types/auth";

const optionalText = (max: number) =>
  z.preprocess((value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }, z.union([z.string().max(max), z.null()]).optional());

const patchSchema = z.object({
  first_name: optionalText(80),
  last_name: optionalText(80),
  phone: optionalText(40),
  work_email: optionalText(200),
});

export async function GET() {
  try {
    const session = await getSessionPayload();
    if (!session?.user) return unauthorizedError();

    return apiSuccess({ profile: session.profile });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to load profile",
      },
      500
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSessionPayload();
    if (!session?.user) return unauthorizedError();

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid profile payload",
        },
        400
      );
    }

    const updates: Record<string, string | null> = {};
    if (parsed.data.first_name !== undefined) {
      updates.first_name = parsed.data.first_name;
    }
    if (parsed.data.last_name !== undefined) {
      updates.last_name = parsed.data.last_name;
    }
    if (parsed.data.phone !== undefined) {
      updates.phone = parsed.data.phone;
    }
    if (parsed.data.work_email !== undefined) {
      updates.work_email = parsed.data.work_email
        ? parsed.data.work_email.toLowerCase()
        : null;
    }

    if (Object.keys(updates).length === 0) {
      return apiSuccess({ profile: session.profile });
    }

    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", session.user.id)
      .select(
        "id, first_name, last_name, phone, work_email, us_license_number, us_license_state, avatar_url"
      )
      .single();

    if (error) {
      return apiError({ code: "PROFILE_ERROR", message: error.message }, 500);
    }

    return apiSuccess({ profile: data as Profile });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to save profile",
      },
      500
    );
  }
}
