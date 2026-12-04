import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrgContext } from "@/lib/cards/require-org";

export function ownedByFilter(ctx: OrgContext) {
  return {
    organizationId: ctx.organizationId,
    ownerId: ctx.user.id,
  };
}

export function applyOwnerScope<T extends { eq: (column: string, value: string) => T }>(
  query: T,
  ctx: OrgContext
): T {
  return query
    .eq("organization_id", ctx.organizationId)
    .eq("created_by", ctx.user.id);
}

export async function assertOwnedCustomer(
  supabase: SupabaseClient,
  ctx: OrgContext,
  customerId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("customers")
    .select("id")
    .eq("id", customerId)
    .eq("organization_id", ctx.organizationId)
    .eq("created_by", ctx.user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.id);
}

export async function assertOwnedCampaign(
  supabase: SupabaseClient,
  ctx: OrgContext,
  campaignId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .eq("organization_id", ctx.organizationId)
    .eq("created_by", ctx.user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.id);
}

export async function assertOwnedGreetingCard(
  supabase: SupabaseClient,
  ctx: OrgContext,
  cardId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("greeting_cards")
    .select("id")
    .eq("id", cardId)
    .eq("organization_id", ctx.organizationId)
    .eq("created_by", ctx.user.id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.id);
}
