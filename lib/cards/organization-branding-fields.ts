import type { SupabaseClient } from "@supabase/supabase-js";
import { formatOrganizationBrandLine } from "@/lib/cards/organization-brand-line";
import type { GreetingCardFieldValues } from "@/lib/types/cards";

type OrgIndustryRel =
  | { name?: string | null }
  | { name?: string | null }[]
  | null
  | undefined;

function industryNameFromRel(rel: OrgIndustryRel): string | null {
  if (!rel) return null;
  if (Array.isArray(rel)) return rel[0]?.name?.trim() || null;
  return rel.name?.trim() || null;
}

export async function loadOrganizationBrandingFieldValues(
  client: SupabaseClient,
  organizationId: string
): Promise<GreetingCardFieldValues> {
  const [{ data: branding }, { data: organization }] = await Promise.all([
    client
      .from("organization_branding")
      .select("logo_url")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    client
      .from("organizations")
      .select("name, industry:industries(name)")
      .eq("id", organizationId)
      .maybeSingle(),
  ]);

  const values: GreetingCardFieldValues = {};
  const logoUrl = branding?.logo_url?.trim();
  if (logoUrl) values.company_logo = logoUrl;

  const orgLine = formatOrganizationBrandLine(
    organization?.name ?? null,
    industryNameFromRel(organization?.industry as OrgIndustryRel)
  );
  if (orgLine) values.organization_line = orgLine;

  return values;
}
