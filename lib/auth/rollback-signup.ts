import { createAdminClient } from "@/lib/supabase/admin";

export type RollbackAuthSignupInput = {
  userId?: string | null;
  organizationId?: string | null;
};

export async function rollbackAuthSignup(
  input: RollbackAuthSignupInput
): Promise<void> {
  const admin = createAdminClient();

  if (input.userId) {
    try {
      await admin.auth.admin.deleteUser(input.userId);
    } catch {
    }
  }

  if (input.organizationId) {
    try {
      await admin.from("organizations").delete().eq("id", input.organizationId);
    } catch {
    }
  }
}
