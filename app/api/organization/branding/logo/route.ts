import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { apiError, apiSuccess } from "@/lib/api/response";
import { requireActiveOrganization } from "@/lib/cards/require-org";
import { upsertOrganizationBranding } from "@/lib/organization/branding-store";
import { requireOrganizationOwner } from "@/lib/organization/require-owner";
import { parseImageUpload } from "@/lib/storage/image-upload";
import { publicObjectUrl } from "@/lib/storage/public-url";

export async function POST(request: Request) {
  try {
    const ctx = await requireActiveOrganization();
    if ("response" in ctx) return ctx.response;

    const ownerGate = requireOrganizationOwner(ctx);
    if (ownerGate) return ownerGate.response;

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
      { fieldLabel: "Logo" }
    );
    if (!parsed.ok) {
      return apiError(
        { code: "VALIDATION_ERROR", message: parsed.message },
        400
      );
    }

    const path = `${ctx.organizationId}/logo.${parsed.extension}`;
    const admin = createAdminClient();
    const { error: uploadError } = await admin.storage
      .from("org-assets")
      .upload(path, parsed.buffer, {
        contentType: parsed.contentType,
        upsert: true,
      });

    if (uploadError) {
      return apiError(
        {
          code: "UPLOAD_ERROR",
          message: uploadError.message || "Failed to upload logo",
        },
        500
      );
    }

    const logoUrl = `${publicObjectUrl("org-assets", path)}?v=${Date.now()}`;

    const supabase = createClient();
    const { data, error } = await upsertOrganizationBranding(
      supabase,
      ctx.organizationId,
      { logo_url: logoUrl }
    );

    if (error || !data) {
      return apiError(
        {
          code: "BRANDING_ERROR",
          message: error?.message ?? "Failed to save logo",
        },
        500
      );
    }

    return apiSuccess({
      branding: data,
      logo_url: logoUrl,
      canEdit: true,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to upload logo",
      },
      500
    );
  }
}

export async function DELETE() {
  try {
    const ctx = await requireActiveOrganization();
    if ("response" in ctx) return ctx.response;

    const ownerGate = requireOrganizationOwner(ctx);
    if (ownerGate) return ownerGate.response;

    const admin = createAdminClient();
    // Best-effort remove common logo object names under the org folder
    const candidates = ["png", "jpg", "jpeg", "webp"].map(
      (ext) => `${ctx.organizationId}/logo.${ext}`
    );
    await admin.storage.from("org-assets").remove(candidates);

    const supabase = createClient();
    const { data, error } = await upsertOrganizationBranding(
      supabase,
      ctx.organizationId,
      { logo_url: null }
    );

    if (error || !data) {
      return apiError(
        {
          code: "BRANDING_ERROR",
          message: error?.message ?? "Failed to clear logo",
        },
        500
      );
    }

    return apiSuccess({
      branding: data,
      logo_url: null,
      canEdit: true,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to clear logo",
      },
      500
    );
  }
}
