import { createClient } from "@/lib/supabase/server";
import { getActiveOrganizationIdFromCookie } from "@/lib/auth/active-organization";
import { isPlatformAdmin } from "@/lib/auth/platform-admin";
import type {
  OrganizationMembership,
  PendingMembershipSummary,
  Profile,
  SessionPayload,
} from "@/lib/types/auth";

export { getAppUrl } from "@/lib/app-url";

type MembershipRow = OrganizationMembership & {
  created_at?: string | null;
  organization?: {
    id: string;
    name: string;
    slug: string;
    industry_id?: string;
    industry?: {
      id: string;
      name: string;
      slug: string;
    } | null;
  } | null;
};

function normalizeMembership(row: MembershipRow): OrganizationMembership {
  const organization = row.organization
    ? {
        id: row.organization.id,
        name: row.organization.name,
        slug: row.organization.slug,
        industry_id: row.organization.industry_id,
        industry: row.organization.industry ?? null,
      }
    : null;

  return {
    id: row.id,
    organization_id: row.organization_id,
    user_id: row.user_id,
    role: row.role,
    status: row.status,
    organization,
  };
}

function normalizePending(row: MembershipRow): PendingMembershipSummary {
  return {
    id: row.id,
    organization_id: row.organization_id,
    status: "pending",
    role: row.role,
    created_at: row.created_at ?? null,
    organization: row.organization
      ? {
          id: row.organization.id,
          name: row.organization.name,
          slug: row.organization.slug,
          industry_id: row.organization.industry_id,
          industry: row.organization.industry ?? null,
        }
      : null,
  };
}

export async function getSessionPayload(): Promise<SessionPayload | null> {
  const supabase = createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  const platformAdmin = await isPlatformAdmin(user.id);
  const emailVerified = Boolean(user.email_confirmed_at);

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "id, first_name, last_name, phone, work_email, us_license_number, us_license_state"
    )
    .eq("id", user.id)
    .maybeSingle();

  if (platformAdmin) {
    return {
      user: {
        id: user.id,
        email: user.email ?? null,
      },
      profile: (profile as Profile | null) ?? null,
      membership: null,
      memberships: [],
      pendingMembership: null,
      activeOrganizationId: null,
      isPlatformAdmin: true,
      canUseMemberOrganizations: false,
      emailVerified,
    };
  }

  const membershipSelect = `
      id,
      organization_id,
      user_id,
      role,
      status,
      created_at,
      organization:organizations (
        id,
        name,
        slug,
        industry_id,
        industry:industries (
          id,
          name,
          slug
        )
      )
    `;

  const { data: activeRows } = await supabase
    .from("organization_members")
    .select(membershipSelect)
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("created_at", { ascending: true });

  const memberships = ((activeRows as MembershipRow[] | null) ?? []).map(
    normalizeMembership
  );

  const cookieOrgId = getActiveOrganizationIdFromCookie();
  const activeFromCookie = cookieOrgId
    ? memberships.find((m) => m.organization_id === cookieOrgId) ?? null
    : null;
  const activeMembership =
    memberships.length === 1
      ? memberships[0] ?? null
      : activeFromCookie ?? memberships[0] ?? null;

  let pendingMembership: PendingMembershipSummary | null = null;
  if (!activeMembership) {
    const { data: pendingRow } = await supabase
      .from("organization_members")
      .select(membershipSelect)
      .eq("user_id", user.id)
      .eq("status", "pending")
      .eq("role", "member")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (pendingRow) {
      pendingMembership = normalizePending(pendingRow as MembershipRow);
    }
  }

  return {
    user: {
      id: user.id,
      email: user.email ?? null,
    },
    profile: (profile as Profile | null) ?? null,
    membership: activeMembership,
    memberships: activeMembership ? [activeMembership] : [],
    pendingMembership,
    activeOrganizationId: activeMembership?.organization_id ?? null,
    isPlatformAdmin: false,
    canUseMemberOrganizations: true,
    emailVerified,
  };
}
