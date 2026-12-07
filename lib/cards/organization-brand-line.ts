export function formatOrganizationBrandLine(
  organizationName?: string | null,
  industryName?: string | null
): string | undefined {
  const org = organizationName?.trim();
  const industry = industryName?.trim();
  if (!org && !industry) return undefined;
  if (org && industry) return `${org} - ${industry.toUpperCase()}`;
  if (org) return org;
  return industry!.toUpperCase();
}
