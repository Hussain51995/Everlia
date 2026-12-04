import { createAdminClient } from "@/lib/supabase/admin";
import type {
  DiscoverableOrganizationSummary,
} from "@/lib/types/onboarding";
import type {
  OrganizationJoinPolicy,
  OrganizationWorkspaceType,
} from "@/lib/types/auth";

export type DiscoverSearchResult = {
  organizations: DiscoverableOrganizationSummary[];
  totalCount: number;
  limit: number;
  offset: number;
  query: string;
};

export async function searchJoinableOrganizationsForSignup(params: {
  industryId: string;
  query?: string;
  limit?: number;
  offset?: number;
}): Promise<DiscoverSearchResult> {
  const limit = Math.max(1, Math.min(params.limit ?? 20, 50));
  const offset = Math.max(0, params.offset ?? 0);
  const query = params.query?.trim() ?? "";
  const admin = createAdminClient();

  let countQuery = admin
    .from("organizations")
    .select("id", { count: "exact", head: true })
    .eq("industry_id", params.industryId)
    .eq("is_active", true)
    .eq("onboarding_status", "active")
    .eq("is_discoverable", true)
    .in("workspace_type", ["company", "team"]);

  let listQuery = admin
    .from("organizations")
    .select(
      `
      id,
      name,
      slug,
      industry_id,
      workspace_type,
      join_policy
    `
    )
    .eq("industry_id", params.industryId)
    .eq("is_active", true)
    .eq("onboarding_status", "active")
    .eq("is_discoverable", true)
    .in("workspace_type", ["company", "team"])
    .order("name", { ascending: true })
    .range(offset, offset + limit - 1);

  if (query) {
    const safe = query.replace(/[%_,]/g, " ").replace(/\s+/g, " ").trim();
    if (safe) {
      const pattern = `%${safe}%`;
      countQuery = countQuery.or(
        `name.ilike.${pattern},slug.ilike.${pattern}`
      );
      listQuery = listQuery.or(
        `name.ilike.${pattern},slug.ilike.${pattern}`
      );
    }
  }

  const [{ count, error: countError }, { data, error: listError }] =
    await Promise.all([countQuery, listQuery]);

  if (countError) throw new Error(countError.message);
  if (listError) throw new Error(listError.message);

  const organizations: DiscoverableOrganizationSummary[] = (data ?? []).map(
    (org) => ({
      id: org.id as string,
      name: org.name as string,
      slug: org.slug as string,
      industryId: org.industry_id as string,
      workspaceType: org.workspace_type as OrganizationWorkspaceType,
      joinPolicy:
        (org.join_policy as OrganizationJoinPolicy) === "verified_domain"
          ? "approval_required"
          : (org.join_policy as OrganizationJoinPolicy),
      matchedDomain: null,
    })
  );

  return {
    organizations,
    totalCount: count ?? 0,
    limit,
    offset,
    query,
  };
}
