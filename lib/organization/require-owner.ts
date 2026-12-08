import { apiError } from "@/lib/api/response";
import type { OrgContext } from "@/lib/cards/require-org";

export function requireOrganizationOwner(
  ctx: OrgContext
): { response: Response } | null {
  const membership =
    ctx.session.memberships.find(
      (m) => m.organization_id === ctx.organizationId
    ) ?? ctx.session.membership;

  if (membership?.role !== "owner") {
    return {
      response: apiError(
        {
          code: "OWNER_REQUIRED",
          message: "Only the organization owner can update branding",
        },
        403
      ),
    };
  }

  return null;
}
