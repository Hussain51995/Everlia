import type {
  DiscoverableOrganizationSummary,
  DiscoveryResult,
} from "@/lib/types/onboarding";
import type { OrganizationJoinPolicy } from "@/lib/types/auth";

export function buildDiscoveryResult(params: {
  email: string | null;
  domain: string | null;
  organizations: DiscoverableOrganizationSummary[];
}): DiscoveryResult {
  if (!params.email || !params.domain) {
    return {
      state: "invalid_email",
      email: null,
      domain: null,
      organizations: [],
      message: "Enter a valid email address",
    };
  }

  return {
    state: "ready",
    email: params.email,
    domain: params.domain,
    organizations: params.organizations,
    paths: {
      canContinueIndependent: true,
      canRequestOrganization: true,
      canUseInvitation: true,
      canJoinListedOrganization: params.organizations.length > 0,
    },
    message:
      params.organizations.length > 0
        ? "Choose an organization to request to join, or use an invitation token."
        : "No joinable organizations are listed for this industry yet. Use an invitation or create your own workspace.",
  };
}

export function sortDiscoverableOrganizations(
  matches: DiscoverableOrganizationSummary[]
): DiscoverableOrganizationSummary[] {
  return [...matches].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  );
}

export function summaryJoinPolicy(
  org: DiscoverableOrganizationSummary
): OrganizationJoinPolicy {
  return org.joinPolicy;
}
