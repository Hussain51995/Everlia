"use client";

import { create } from "zustand";
import type {
  AuthUser,
  OrganizationMembership,
  PendingMembershipSummary,
  Profile,
  SessionPayload,
} from "@/lib/types/auth";
import type {
  DiscoverableOrganizationSummary,
  DiscoveryResult,
} from "@/lib/types/onboarding";

export type SignupWizardStep = 1 | 2 | 3;
/** Workspace path after account details. Invitation is a join sub-path. */
export type SignupIntent = "join" | "independent" | "invitation";
export type SignupAccountMode = "new" | "existing";

type AuthState = {
  user: AuthUser | null;
  profile: Profile | null;
  membership: OrganizationMembership | null;
  memberships: OrganizationMembership[];
  pendingMembership: PendingMembershipSummary | null;
  activeOrganizationId: string | null;
  isPlatformAdmin: boolean;
  canUseMemberOrganizations: boolean;
  emailVerified: boolean;
  sessionReady: boolean;

  signupStep: SignupWizardStep;
  industryId: string | null;
  organizationId: string | null;
  signupEmail: string;
  discoveryResult: DiscoveryResult | null;
  signupIntent: SignupIntent | null;
  invitationToken: string;
  accountMode: SignupAccountMode;
  selectedDiscoverableOrg: DiscoverableOrganizationSummary | null;

  setSession: (session: SessionPayload | null) => void;
  clearSession: () => void;
  setSessionReady: (ready: boolean) => void;
  setSignupStep: (step: SignupWizardStep) => void;
  setIndustryId: (industryId: string | null) => void;
  setOrganizationId: (organizationId: string | null) => void;
  setSignupEmail: (email: string) => void;
  setDiscoveryResult: (result: DiscoveryResult | null) => void;
  setSignupIntent: (intent: SignupIntent | null) => void;
  setInvitationToken: (token: string) => void;
  setAccountMode: (mode: SignupAccountMode) => void;
  setSelectedDiscoverableOrg: (
    org: DiscoverableOrganizationSummary | null
  ) => void;
  resetSignupWizard: () => void;
};

const initialSignupState = {
  signupStep: 1 as SignupWizardStep,
  industryId: null as string | null,
  organizationId: null as string | null,
  signupEmail: "",
  discoveryResult: null as DiscoveryResult | null,
  signupIntent: null as SignupIntent | null,
  invitationToken: "",
  accountMode: "new" as SignupAccountMode,
  selectedDiscoverableOrg: null as DiscoverableOrganizationSummary | null,
};

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profile: null,
  membership: null,
  memberships: [],
  pendingMembership: null,
  activeOrganizationId: null,
  isPlatformAdmin: false,
  canUseMemberOrganizations: false,
  emailVerified: false,
  sessionReady: false,
  ...initialSignupState,

  setSession: (session) =>
    set({
      user: session?.user ?? null,
      profile: session?.profile ?? null,
      membership: session?.membership ?? null,
      memberships: session?.memberships ?? [],
      pendingMembership: session?.pendingMembership ?? null,
      activeOrganizationId: session?.activeOrganizationId ?? null,
      isPlatformAdmin: session?.isPlatformAdmin ?? false,
      canUseMemberOrganizations: session?.canUseMemberOrganizations ?? false,
      emailVerified: session?.emailVerified ?? false,
      sessionReady: true,
    }),

  clearSession: () =>
    set({
      user: null,
      profile: null,
      membership: null,
      memberships: [],
      pendingMembership: null,
      activeOrganizationId: null,
      isPlatformAdmin: false,
      canUseMemberOrganizations: false,
      emailVerified: false,
      sessionReady: true,
    }),

  setSessionReady: (sessionReady) => set({ sessionReady }),

  setSignupStep: (signupStep) => set({ signupStep }),

  setIndustryId: (industryId) =>
    set({
      industryId,
      organizationId: null,
      discoveryResult: null,
      signupIntent: null,
      selectedDiscoverableOrg: null,
      invitationToken: "",
    }),

  setOrganizationId: (organizationId) => set({ organizationId }),

  setSignupEmail: (signupEmail) => set({ signupEmail }),

  setDiscoveryResult: (discoveryResult) => set({ discoveryResult }),

  setSignupIntent: (signupIntent) => set({ signupIntent }),

  setInvitationToken: (invitationToken) => set({ invitationToken }),

  setAccountMode: (accountMode) => set({ accountMode }),

  setSelectedDiscoverableOrg: (selectedDiscoverableOrg) =>
    set({
      selectedDiscoverableOrg,
      organizationId: selectedDiscoverableOrg?.id ?? null,
    }),

  resetSignupWizard: () => set({ ...initialSignupState }),
}));
