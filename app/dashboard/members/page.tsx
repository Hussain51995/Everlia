"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PendingMembersPanel } from "@/components/dashboard/PendingMembersPanel";
import { OrganizationInvitationsPanel } from "@/components/dashboard/OrganizationInvitationsPanel";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { useAuthStore } from "@/stores/auth-store";
import { useSession } from "@/hooks/auth";

export default function MembersPage() {
  const router = useRouter();
  const sessionQuery = useSession();
  const sessionReady = useAuthStore((s) => s.sessionReady);
  const membership = useAuthStore((s) => s.membership);
  const activeOrganizationId = useAuthStore((s) => s.activeOrganizationId);

  const canModerate =
    membership?.organization_id === activeOrganizationId &&
    membership?.status === "active" &&
    (membership.role === "owner" ||
      membership.role === "admin" ||
      membership.role === "org_admin");

  useEffect(() => {
    if (!sessionReady || sessionQuery.isLoading) return;
    if (!canModerate) {
      router.replace("/dashboard");
    }
  }, [canModerate, router, sessionQuery.isLoading, sessionReady]);

  if (!sessionReady || sessionQuery.isLoading || !canModerate) {
    return (
      <div className="grid min-h-[40vh] place-items-center rounded-3xl border border-[#C4EBF2] bg-white p-8">
        <ThemeLoader label="Loading…" size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0B1F3D]">
          Team & invitations
        </h1>
        <p className="mt-1 text-sm text-[#557393]">
          Manage join requests and invitations for your organization. Team
          administration is separate from each member&apos;s personal customers,
          campaigns, and cards.
        </p>
      </div>
      <PendingMembersPanel />
      <OrganizationInvitationsPanel />
    </div>
  );
}
