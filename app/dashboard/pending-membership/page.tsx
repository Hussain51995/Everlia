"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PendingMembershipPanel } from "@/components/dashboard/PendingMembershipPanel";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { useSession } from "@/hooks/auth";
import { useAuthStore } from "@/stores/auth-store";

export default function PendingMembershipPage() {
  const router = useRouter();
  const sessionQuery = useSession();
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const membership = useAuthStore((state) => state.membership);
  const pendingMembership = useAuthStore((state) => state.pendingMembership);

  useEffect(() => {
    if (!sessionReady || sessionQuery.isLoading) return;
    if (membership) {
      router.replace("/dashboard");
      return;
    }
    if (!pendingMembership) {
      router.replace("/dashboard/join-organization");
    }
  }, [
    membership,
    pendingMembership,
    router,
    sessionQuery.isLoading,
    sessionReady,
  ]);

  if (!sessionReady || sessionQuery.isLoading || membership || !pendingMembership) {
    return (
      <div className="grid min-h-[40vh] place-items-center rounded-3xl border border-[#C4EBF2] bg-white p-8">
        <ThemeLoader label="Loading…" size="lg" />
      </div>
    );
  }

  return <PendingMembershipPanel />;
}
