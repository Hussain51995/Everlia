import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrganizationBranding } from "@/lib/types/cards";

export async function upsertOrganizationBranding(
  supabase: SupabaseClient,
  organizationId: string,
  updates: Partial<
    Pick<OrganizationBranding, "logo_url" | "sender_display_name">
  >
): Promise<{ data: OrganizationBranding | null; error: { message: string } | null }> {
  const { data: existing, error: readError } = await supabase
    .from("organization_branding")
    .select("*")
    .eq("organization_id", organizationId)
    .maybeSingle();

  if (readError) {
    return { data: null, error: readError };
  }

  if (existing) {
    const { data, error } = await supabase
      .from("organization_branding")
      .update(updates)
      .eq("organization_id", organizationId)
      .select("*")
      .single();
    return { data: data as OrganizationBranding | null, error };
  }

  const { data, error } = await supabase
    .from("organization_branding")
    .insert({
      organization_id: organizationId,
      logo_url: updates.logo_url ?? null,
      sender_display_name: updates.sender_display_name ?? null,
    })
    .select("*")
    .single();

  return { data: data as OrganizationBranding | null, error };
}
