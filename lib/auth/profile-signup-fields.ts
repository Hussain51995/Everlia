import { createAdminClient } from "@/lib/supabase/admin";

export type ProfileSignupFields = {
  workEmail?: string | null;
  usLicenseNumber?: string | null;
  usLicenseState?: string | null;
};

export async function setProfileSignupFields(
  userId: string,
  fields: ProfileSignupFields
): Promise<void> {
  const updates: Record<string, string> = {};

  const workEmail = fields.workEmail?.trim().toLowerCase();
  if (workEmail) updates.work_email = workEmail;

  const licenseNumber = fields.usLicenseNumber?.trim();
  if (licenseNumber) updates.us_license_number = licenseNumber;

  const licenseState = fields.usLicenseState?.trim().toUpperCase();
  if (licenseState) updates.us_license_state = licenseState;

  if (Object.keys(updates).length === 0) return;

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update(updates)
    .eq("id", userId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function setProfileWorkEmail(
  userId: string,
  workEmail: string | null | undefined
): Promise<void> {
  await setProfileSignupFields(userId, { workEmail });
}
