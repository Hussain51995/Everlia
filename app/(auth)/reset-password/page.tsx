import { AuthLayout } from "@/components/auth/AuthLayout";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { createClient } from "@/lib/supabase/server";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reset Password - Everlia CRM",
  description: "Choose a new password for your Everlia account.",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams?: { error?: string };
}) {
  const linkError = searchParams?.error ?? null;
  let hasValidSession = false;

  if (linkError !== "expired") {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      hasValidSession = Boolean(user);
    } catch {
      hasValidSession = false;
    }
  }

  return (
    <AuthLayout
      title={hasValidSession ? "Set a new password" : "Reset link expired"}
      subtitle={
        hasValidSession
          ? "Choose a strong password to secure your Everlia account."
          : "Request a fresh password reset link to regain access to your account."
      }
    >
      <ResetPasswordForm
        hasValidSession={hasValidSession}
        linkError={linkError}
      />
    </AuthLayout>
  );
}
