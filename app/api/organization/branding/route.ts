import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { apiError, apiSuccess } from "@/lib/api/response";
import { requireActiveOrganization } from "@/lib/cards/require-org";
import { upsertOrganizationBranding } from "@/lib/organization/branding-store";
import { requireOrganizationOwner } from "@/lib/organization/require-owner";
import type { OrganizationBranding } from "@/lib/types/cards";

const emptyBranding = (organizationId: string): OrganizationBranding => ({
  organization_id: organizationId,
  logo_url: null,
  sender_display_name: null,
  return_address_line1: null,
  return_address_line2: null,
  return_city: null,
  return_province_or_state: null,
  return_postal_or_zip: null,
  return_country_code: "US",
});

const optionalName = z.preprocess((value) => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}, z.union([z.string().max(120), z.null()]).optional());

const patchSchema = z.object({
  sender_display_name: optionalName,
});

export async function GET() {
  try {
    const ctx = await requireActiveOrganization();
    if ("response" in ctx) return ctx.response;

    const supabase = createClient();
    const { data, error } = await supabase
      .from("organization_branding")
      .select("*")
      .eq("organization_id", ctx.organizationId)
      .maybeSingle();

    if (error) {
      return apiError({ code: "BRANDING_ERROR", message: error.message }, 500);
    }

    const membership =
      ctx.session.memberships.find(
        (m) => m.organization_id === ctx.organizationId
      ) ?? ctx.session.membership;

    return apiSuccess({
      branding:
        (data as OrganizationBranding | null) ??
        emptyBranding(ctx.organizationId),
      canEdit: membership?.role === "owner",
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to load branding",
      },
      500
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireActiveOrganization();
    if ("response" in ctx) return ctx.response;

    const ownerGate = requireOrganizationOwner(ctx);
    if (ownerGate) return ownerGate.response;

    const body = await request.json().catch(() => null);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid branding payload",
        },
        400
      );
    }

    if (parsed.data.sender_display_name === undefined) {
      return apiError(
        {
          code: "VALIDATION_ERROR",
          message: "No branding fields to update",
        },
        400
      );
    }

    const supabase = createClient();
    const { data, error } = await upsertOrganizationBranding(
      supabase,
      ctx.organizationId,
      { sender_display_name: parsed.data.sender_display_name }
    );

    if (error || !data) {
      return apiError(
        {
          code: "BRANDING_ERROR",
          message: error?.message ?? "Failed to save branding",
        },
        500
      );
    }

    return apiSuccess({
      branding: data,
      canEdit: true,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error ? error.message : "Failed to save branding",
      },
      500
    );
  }
}
