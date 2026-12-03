import type { OrganizationJoinPolicy } from "@/lib/types/auth";
import type { MembershipActivation } from "@/lib/types/onboarding";

export type JoinMembershipIntent =
  | {
      kind: "blocked";
      activation: Extract<MembershipActivation, "invitation_required">;
      message: string;
    }
  | {
      kind: "upsert";
      targetStatus: "pending" | "active";
      activationIfUnverified: "email_unverified";
      requiresVerifiedEmailForActive: boolean;
      pendingMessage: string;
      activeMessage: (organizationName: string) => string;
    };

export function resolveJoinMembershipIntent(params: {
  policy: OrganizationJoinPolicy;
  hasInvitation: boolean;
  organizationName: string;
}): JoinMembershipIntent {
  const { hasInvitation } = params;
  const policy =
    params.policy === "verified_domain"
      ? "approval_required"
      : params.policy;

  if (policy === "invite_only" && !hasInvitation) {
    return {
      kind: "blocked",
      activation: "invitation_required",
      message: "This organization requires a valid invitation to join",
    };
  }

  const wantsActive = policy !== "approval_required" || hasInvitation;

  return {
    kind: "upsert",
    targetStatus: wantsActive ? "active" : "pending",
    activationIfUnverified: "email_unverified",
    requiresVerifiedEmailForActive: wantsActive,
    pendingMessage: `Join request submitted for ${params.organizationName}. An organization admin must approve access.`,
    activeMessage: (name) => `You joined ${name}`,
  };
}
