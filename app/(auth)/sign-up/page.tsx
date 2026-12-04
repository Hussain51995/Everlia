import { AuthLayout } from "@/components/auth/AuthLayout";
import { SignUpWizard } from "@/components/auth/signup";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create Account - Everlia CRM",
  description:
    "Select your industry, create your account, then create a workspace or join your team. Personal and business emails are supported.",
};

export default function SignUpPage() {
  return (
    <AuthLayout
      title="Create your account"
      subtitle="Select your industry, create your account, then create a workspace or join an existing organization."
    >
      <SignUpWizard />
    </AuthLayout>
  );
}
