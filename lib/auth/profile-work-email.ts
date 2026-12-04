import { createAdminClient } from "@/lib/supabase/admin";

export async function setProfileWorkEmail(
  userId: string,
  workEmail: string | null | undefined
): Promise<void> {
  const normalized = workEmail?.trim().toLowerCase() || null;
  if (!normalized) return;

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ work_email: normalized })
    .eq("id", userId);

  if (error) {
    throw new Error(error.message);
  }
}
