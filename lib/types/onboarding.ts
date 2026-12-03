import type {
  OrganizationJoinPolicy,
  OrganizationWorkspaceType,
} from "@/lib/types/auth";

export type DiscoveryState = "ready" | "invalid_email";

export type DiscoverableOrganizationSummary = {
  id: string;
  name: string;
  slug: string;
  industryId: string;
  workspaceType: OrganizationWorkspaceType;
  joinPolicy: OrganizationJoinPolicy;
  /** Optional metadata only — never used for membership eligibility. */
  matchedDomain: string | null;
};

export type DiscoveryReadyPaths = {
  canContinueIndependent: true;
  canRequestOrganization: true;
  canUseInvitation: true;
  canJoinListedOrganization: boolean;
};

export type DiscoveryResult =
  | {
      state: "invalid_email";
      email: null;
      domain: null;
      organizations: [];
      message: string;
    }
  | {
      state: "ready";
      email: string;
      domain: string;
      organizations: DiscoverableOrganizationSummary[];
      paths: DiscoveryReadyPaths;
      message: string;
    };

export type MembershipActivation =
  | "active"
  | "pending"
  | "already_member"
  | "already_has_organization"
  | "invitation_required"
  | "domain_mismatch"
  | "email_unverified";

export type RequestMembershipResult = {
  activation: MembershipActivation;
  organizationId: string;
  organizationName: string;
  membershipId: string | null;
  membershipStatus: "pending" | "active" | "rejected" | null;
  message: string;
};

export type OrganizationRequestSubmitResult = {
  requestId: string;
  status: "pending";
  requestedName: string;
  industryId: string;
};

export type IndependentWorkspaceResult = {
  organizationId: string;
  organizationName: string;
  workspaceType: "independent";
  role: "owner";
};
