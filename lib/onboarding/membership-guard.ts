import { createAdminClient } from "@/lib/supabase/admin";
import type {
  MembershipStatus,
  OrganizationMembership,
} from "@/lib/types/auth";

export const ORGANIZATION_ASSOCIATION_STATUSES: MembershipStatus[] = [
  "active",
  "pending",
  "suspended",
  "inactive",
];

export class OrganizationAssociationError extends Error {
  readonly code = "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION" as const;

  constructor(
    message = "You already belong to an organization and cannot join or create another"
  ) {
    super(message);
    this.name = "OrganizationAssociationError";
  }
}

export function isOrganizationAssociationError(
  error: unknown
): error is OrganizationAssociationError {
  return (
    error instanceof OrganizationAssociationError ||
    (error instanceof Error &&
      (error.message.includes("USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION") ||
        error.message.toLowerCase().includes("at most one organization")))
  );
}

export type OrganizationAssociation = Pick<
  OrganizationMembership,
  "id" | "organization_id" | "user_id" | "role" | "status"
>;

export async function findUserOrganizationAssociation(
  userId: string,
  options?: { excludeOrganizationId?: string }
): Promise<OrganizationAssociation | null> {
  const admin = createAdminClient();
  let query = admin
    .from("organization_members")
    .select("id, organization_id, user_id, role, status")
    .eq("user_id", userId)
    .in("status", ORGANIZATION_ASSOCIATION_STATUSES)
    .order("created_at", { ascending: true })
    .limit(1);

  if (options?.excludeOrganizationId) {
    query = query.neq("organization_id", options.excludeOrganizationId);
  }

  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(error.message);
  return (data as OrganizationAssociation | null) ?? null;
}

export async function assertUserCanAcquireOrganization(params: {
  userId: string;
  organizationId?: string;
}): Promise<OrganizationAssociation | null> {
  const existing = await findUserOrganizationAssociation(params.userId);

  if (!existing) return null;

  if (
    params.organizationId &&
    existing.organization_id === params.organizationId
  ) {
    return existing;
  }

  throw new OrganizationAssociationError(
    existing.status === "pending"
      ? "You already have a pending organization membership and cannot join or create another organization"
      : "You already belong to an organization and cannot join or create another"
  );
}

export function membershipAlreadyAssociated(
  existing: OrganizationAssociation | null,
  organizationId: string
): boolean {
  return Boolean(
    existing && existing.organization_id === organizationId
  );
}
