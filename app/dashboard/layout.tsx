"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import { useSession } from "@/hooks/auth";
import { useAuthStore } from "@/stores/auth-store";

const SIDEBAR_COLLAPSED_KEY = "everlia-sidebar-collapsed";

const PENDING_ALLOWED = new Set([
  "/dashboard/pending-membership",
  "/dashboard/join-organization",
  "/dashboard/create-workspace",
]);

const ORGLESS_ALLOWED = new Set([
  "/dashboard",
  "/dashboard/join-organization",
  "/dashboard/create-workspace",
  "/dashboard/pending-membership",
]);

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  useSession();

  const sessionReady = useAuthStore((state) => state.sessionReady);
  const membership = useAuthStore((state) => state.membership);
  const pendingMembership = useAuthStore((state) => state.pendingMembership);
  const isPlatformAdmin = useAuthStore((state) => state.isPlatformAdmin);

  useEffect(() => {
    try {
      setSidebarCollapsed(localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1");
    } catch {
    }
  }, []);

  useEffect(() => {
    if (!sessionReady || isPlatformAdmin) return;

    if (pendingMembership && !membership) {
      if (!PENDING_ALLOWED.has(pathname)) {
        router.replace("/dashboard/pending-membership");
      }
      return;
    }

    if (
      !membership &&
      !pendingMembership &&
      pathname.startsWith("/dashboard") &&
      !pathname.startsWith("/dashboard/admin") &&
      !ORGLESS_ALLOWED.has(pathname)
    ) {
      router.replace("/dashboard");
    }
  }, [
    isPlatformAdmin,
    membership,
    pathname,
    pendingMembership,
    router,
    sessionReady,
  ]);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
      }
      return next;
    });
  };

  return (
    <div className="flex min-h-screen w-full bg-[#F0FAFC] text-[#0B1F3D]">
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapsed={toggleSidebarCollapsed}
        onStartCampaign={() => {
          setMobileSidebarOpen(false);
          router.push("/dashboard/campaigns?start=1");
        }}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <DashboardHeader
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        />

        <main className="w-full flex-1 p-4 sm:p-5 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
