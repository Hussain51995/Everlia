"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CreateWorkspacePanel } from "@/components/dashboard/CreateWorkspacePanel";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { useSession } from "@/hooks/auth";
import { useAuthStore } from "@/stores/auth-store";

export default function CreateWorkspacePage() {
  const router = useRouter();
  const sessionQuery = useSession();
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const membership = useAuthStore((state) => state.membership);
  const pendingMembership = useAuthStore((state) => state.pendingMembership);
  const canUseMemberOrganizations = useAuthStore(
    (state) => state.canUseMemberOrganizations
  );
  const isPlatformAdmin = useAuthStore((state) => state.isPlatformAdmin);

  useEffect(() => {
    if (!sessionReady || sessionQuery.isLoading) return;
    if (isPlatformAdmin || !canUseMemberOrganizations) {
      router.replace("/dashboard");
      return;
    }
    if (membership) {
      router.replace("/dashboard");
      return;
    }
    if (pendingMembership) {
      router.replace("/dashboard/pending-membership");
    }
  }, [
    canUseMemberOrganizations,
    isPlatformAdmin,
    membership,
    pendingMembership,
    router,
    sessionQuery.isLoading,
    sessionReady,
  ]);

  if (
    !sessionReady ||
    sessionQuery.isLoading ||
    membership ||
    pendingMembership ||
    isPlatformAdmin ||
    !canUseMemberOrganizations
  ) {
    return (
      <div className="grid min-h-[40vh] place-items-center rounded-3xl border border-[#C4EBF2] bg-white p-8">
        <ThemeLoader label="Loading…" size="lg" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0B1F3D]">
          Create your organization
        </h1>
        <p className="mt-1 text-sm text-[#557393]">
          You&apos;ll be the Owner of this workspace. You can belong to only one
          organization.
        </p>
      </div>
      <CreateWorkspacePanel />
    </div>
  );
}
