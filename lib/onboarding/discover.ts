import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeEmailAndDomain } from "@/lib/onboarding/normalize-email";
import {
  buildDiscoveryResult,
  sortDiscoverableOrganizations,
} from "@/lib/onboarding/discovery-result";
import type {
  DiscoverableOrganizationSummary,
  DiscoveryResult,
} from "@/lib/types/onboarding";
import type {
  OrganizationJoinPolicy,
  OrganizationWorkspaceType,
} from "@/lib/types/auth";

export type DiscoverOrganizationsParams = {
  industryId: string;
  email: string;
};

async function assertActiveIndustry(industryId: string): Promise<void> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("industries")
    .select("id")
    .eq("id", industryId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("Selected industry is invalid or inactive");
  }
}

async function listJoinableOrganizations(
  industryId: string
): Promise<DiscoverableOrganizationSummary[]> {
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("organizations")
    .select(
      `
      id,
      name,
      slug,
      industry_id,
      workspace_type,
      join_policy,
      is_active,
      onboarding_status
    `
    )
    .eq("industry_id", industryId)
    .eq("is_active", true)
    .eq("onboarding_status", "active")
    .eq("is_discoverable", true)
    .in("workspace_type", ["company", "team"])
    .order("name", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const summaries: DiscoverableOrganizationSummary[] = (data ?? []).map(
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

  return sortDiscoverableOrganizations(summaries);
}

export async function discoverOrganizations(
  params: DiscoverOrganizationsParams
): Promise<DiscoveryResult> {
  const normalized = normalizeEmailAndDomain(params.email);
  if (!normalized) {
    return buildDiscoveryResult({
      email: null,
      domain: null,
      organizations: [],
    });
  }

  await assertActiveIndustry(params.industryId);

  const organizations = await listJoinableOrganizations(params.industryId);

  return buildDiscoveryResult({
    email: normalized.email,
    domain: normalized.domain,
    organizations,
  });
}

export async function assertDiscoverableOrganization(params: {
  industryId: string;
  email: string;
  organizationId: string;
}): Promise<DiscoverableOrganizationSummary> {
  const result = await discoverOrganizations({
    industryId: params.industryId,
    email: params.email,
  });

  if (result.state !== "ready") {
    throw new Error("Organization is not eligible for joining");
  }

  const match = result.organizations.find(
    (org) => org.id === params.organizationId
  );
  if (!match) {
    throw new Error("Organization is not eligible for joining");
  }

  return match;
}
