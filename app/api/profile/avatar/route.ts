import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { apiError, apiSuccess, unauthorizedError } from "@/lib/api/response";
import { getSessionPayload } from "@/lib/auth/session";
import { parseImageUpload } from "@/lib/storage/image-upload";
import { publicObjectUrl } from "@/lib/storage/public-url";
import type { Profile } from "@/lib/types/auth";

const PROFILE_SELECT =
  "id, first_name, last_name, phone, work_email, us_license_number, us_license_state, avatar_url";

export async function POST(request: Request) {
  try {
    const session = await getSessionPayload();
    if (!session?.user) return unauthorizedError();

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return apiError(
        { code: "VALIDATION_ERROR", message: "Expected multipart form data" },
        400
      );
    }

    const file = formData.get("file");
    const parsed = await parseImageUpload(
      file instanceof File ? file : null,
      { fieldLabel: "Avatar" }
    );
    if (!parsed.ok) {
      return apiError(
        { code: "VALIDATION_ERROR", message: parsed.message },
        400
      );
    }

    const path = `${session.user.id}/avatar.${parsed.extension}`;
    const admin = createAdminClient();
    const { error: uploadError } = await admin.storage
      .from("user-avatars")
      .upload(path, parsed.buffer, {
        contentType: parsed.contentType,
        upsert: true,
      });

    if (uploadError) {
      return apiError(
        {
          code: "UPLOAD_ERROR",
          message: uploadError.message || "Failed to upload avatar",
        },
        500
      );
    }

    const otherExts = ["png", "jpg", "jpeg", "webp"].filter(
      (ext) => ext !== parsed.extension
    );
    if (otherExts.length) {
      await admin.storage
        .from("user-avatars")
        .remove(otherExts.map((ext) => `${session.user.id}/avatar.${ext}`));
    }

    const avatarUrl = `${publicObjectUrl("user-avatars", path)}?v=${Date.now()}`;
    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ avatar_url: avatarUrl })
      .eq("id", session.user.id)
      .select(PROFILE_SELECT)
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
          error instanceof Error ? error.message : "Failed to upload avatar",
      },
      500
    );
  }
}

export async function DELETE() {
  try {
    const session = await getSessionPayload();
    if (!session?.user) return unauthorizedError();

    const admin = createAdminClient();
    const candidates = ["png", "jpg", "jpeg", "webp"].map(
      (ext) => `${session.user.id}/avatar.${ext}`
    );
    await admin.storage.from("user-avatars").remove(candidates);

    const supabase = createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ avatar_url: null })
      .eq("id", session.user.id)
      .select(PROFILE_SELECT)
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
          error instanceof Error ? error.message : "Failed to clear avatar",
      },
      500
    );
  }
}
