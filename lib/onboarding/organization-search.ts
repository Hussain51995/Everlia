import { createClient } from "@/lib/supabase/server";
import type {
  DiscoverableOrganization,
  OrganizationJoinPolicy,
  OrganizationWorkspaceType,
} from "@/lib/types/auth";

export type OrganizationSearchResult = {
  organizations: DiscoverableOrganization[];
  totalCount: number;
  limit: number;
  offset: number;
  query: string;
};

type RpcRow = {
  id: string;
  name: string;
  slug: string;
  industry_id: string;
  industry_name: string;
  logo_url: string | null;
  public_city: string | null;
  public_description: string | null;
  join_policy: OrganizationJoinPolicy;
  workspace_type: OrganizationWorkspaceType;
  total_count: number | string;
};

export async function searchDiscoverableOrganizations(params: {
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<OrganizationSearchResult> {
  const limit = Math.max(1, Math.min(params.limit ?? 20, 50));
  const offset = Math.max(0, params.offset ?? 0);
  const query = params.query?.trim() ?? "";

  const supabase = createClient();
  const { data, error } = await supabase.rpc(
    "search_discoverable_organizations",
    {
      p_query: query || null,
      p_limit: limit,
      p_offset: offset,
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  const rows = (data as RpcRow[] | null) ?? [];
  const totalCount =
    rows.length > 0 ? Number(rows[0]!.total_count) : 0;

  return {
    organizations: rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      industryId: row.industry_id,
      industryName: row.industry_name,
      logoUrl: row.logo_url,
      publicCity: row.public_city,
      publicDescription: row.public_description,
      joinPolicy:
        row.join_policy === "verified_domain"
          ? "approval_required"
          : row.join_policy,
      workspaceType: row.workspace_type,
    })),
    totalCount,
    limit,
    offset,
    query,
  };
}
