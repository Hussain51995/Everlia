import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, apiSuccess } from "@/lib/api/response";
import { requireActiveOrganization } from "@/lib/cards/require-org";
import { presentCardArtworkUrls } from "@/lib/storage/present-card-artwork";
import type { GreetingCard } from "@/lib/types/cards";

type Params = { params: { id: string } };

export async function GET(request: Request, { params }: Params) {
  try {
    const ctx = await requireActiveOrganization();
    if ("response" in ctx) return ctx.response;

    const purposeParam = new URL(request.url).searchParams.get("purpose");
    const purpose =
      purposeParam === "download" ? "download" : "dashboard_view";

    const supabase = createClient();
    const { data, error } = await supabase
      .from("greeting_cards")
      .select("id, organization_id, created_by, front_artwork_url, back_artwork_url")
      .eq("id", params.id)
      .eq("organization_id", ctx.organizationId)
      .eq("created_by", ctx.user.id)
      .maybeSingle();

    if (error) {
      return apiError({ code: "CARD_ERROR", message: error.message }, 500);
    }
    if (!data) {
      return apiError({ code: "NOT_FOUND", message: "Card not found" }, 404);
    }

    const card = data as Pick<
      GreetingCard,
      | "id"
      | "organization_id"
      | "created_by"
      | "front_artwork_url"
      | "back_artwork_url"
    >;
    const presented = await presentCardArtworkUrls({
      admin: createAdminClient(),
      actor: {
        userId: ctx.user.id,
        organizationId: ctx.organizationId,
        isPlatformAdmin: false,
      },
      organizationId: ctx.organizationId,
      cardId: card.id,
      frontArtworkUrl: card.front_artwork_url,
      backArtworkUrl: card.back_artwork_url,
      purpose,
    });

    return apiSuccess({
      cardId: card.id,
      frontUrl: presented.frontUrl,
      backUrl: presented.backUrl,
      mode: presented.mode,
      expiresInSeconds: presented.expiresInSeconds,
      purpose,
    });
  } catch (error) {
    return apiError(
      {
        code: "SERVER_ERROR",
        message:
          error instanceof Error
            ? error.message
            : "Failed to resolve artwork access",
      },
      500
    );
  }
}
