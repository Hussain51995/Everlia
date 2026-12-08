"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MenuIcon,
  SearchIcon,
  BellIcon,
  SparklesIcon,
  CheckCircleIcon,
  MailIcon,
  BuildingIcon,
  LogOutIcon,
} from "@/components/ui/Icons";
import { useSignOut } from "@/hooks/auth";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api/client";
import type { AppNotification } from "@/lib/types/auth";

interface DashboardHeaderProps {
  onOpenMobileSidebar: () => void;
}

function formatRelativeTime(iso: string) {
  const delta = Date.now() - new Date(iso).getTime();
  const minutes = Math.max(0, Math.floor(delta / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function DashboardHeader({ onOpenMobileSidebar }: DashboardHeaderProps) {
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const signOut = useSignOut();
  const queryClient = useQueryClient();
  const profile = useAuthStore((state) => state.profile);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const membership = useAuthStore((state) => state.membership);
  const pendingMembership = useAuthStore((state) => state.pendingMembership);
  const isPlatformAdmin = useAuthStore((state) => state.isPlatformAdmin);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const canUseMemberOrganizations = useAuthStore(
    (state) => state.canUseMemberOrganizations
  );

  const displayName = [profile?.first_name, profile?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();
  const orgName =
    membership?.organization?.name ??
    pendingMembership?.organization?.name ??
    "No organization";
  const industryName =
    membership?.organization?.industry?.name ??
    pendingMembership?.organization?.industry?.name;

  const notificationsQuery = useQuery({
    queryKey: ["notifications", userId ?? "none"],
    queryFn: () =>
      apiClient<{
        notifications: AppNotification[];
        unreadCount: number;
      }>("/api/notifications"),
    enabled: sessionReady && Boolean(userId),
    refetchInterval: 60_000,
  });

  const markRead = useMutation({
    mutationFn: async () =>
      apiClient("/api/notifications/mark-read", {
        method: "POST",
        body: { all: true },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["notifications", userId ?? "none"],
      });
    },
  });

  const notifications = notificationsQuery.data?.notifications ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;

  const headerSubtitle = useMemo(() => {
    if (isPlatformAdmin || !canUseMemberOrganizations) {
      return "Industries & organizations";
    }
    if (pendingMembership && !membership) {
      return `${orgName} · pending approval`;
    }
    return orgName;
  }, [
    canUseMemberOrganizations,
    isPlatformAdmin,
    membership,
    orgName,
    pendingMembership,
  ]);

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-[#C4EBF2] bg-white/90 px-4 backdrop-blur-md lg:px-8">
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileSidebar}
          className="grid h-10 w-10 place-items-center rounded-xl border border-[#C4EBF2] bg-[#F0FAFC] text-[#0B1F3D] hover:bg-white lg:hidden"
          aria-label="Toggle mobile menu"
        >
          <MenuIcon className="h-5 w-5" />
        </button>

        <div className="hidden sm:block">
          <h2 className="text-base font-extrabold text-[#0B1F3D]">
            {isPlatformAdmin ? "Platform Admin" : "CRM Overview"}
          </h2>
          {sessionReady ? (
            <p className="flex items-center gap-1 text-[11px] text-[#557393]">
              <BuildingIcon className="h-3 w-3 text-[#38B2D1]" />
              <span className="font-semibold text-[#0B1F3D]">
                {headerSubtitle}
              </span>
              {industryName && membership ? (
                <span className="text-[#557393]">· {industryName}</span>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mx-4 flex-1 max-w-md">
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#557393]">
            <SearchIcon className="h-4 w-4" />
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search contacts, properties, or mail tracking ID..."
            className="w-full rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] py-2 pl-9 pr-12 text-xs font-medium text-[#0B1F3D] outline-none transition-all placeholder:text-[#557393]/60 focus:border-[#38B2D1] focus:bg-white focus:ring-4 focus:ring-[#38B2D1]/15"
          />
          <kbd className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 hidden rounded-md border border-[#C4EBF2] bg-white px-1.5 py-0.5 text-[9px] font-bold text-[#557393] sm:inline-block">
            ⌘K
          </kbd>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="relative">
          <button
            onClick={() => {
              setNotificationsOpen((open) => !open);
              if (!notificationsOpen && unreadCount > 0) {
                markRead.mutate();
              }
            }}
            className="relative grid h-10 w-10 place-items-center rounded-xl border border-[#C4EBF2] bg-[#F0FAFC] text-[#0B1F3D] transition-colors hover:bg-white"
            aria-label="Notifications"
          >
            <BellIcon className="h-4 w-4" />
            {unreadCount > 0 ? (
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
            ) : null}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 z-50 mt-2 w-80 rounded-3xl border border-[#C4EBF2] bg-white p-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#C4EBF2] pb-3">
                <div className="text-xs font-extrabold text-[#0B1F3D]">
                  Notifications
                </div>
                <span className="rounded-full bg-[#38B2D1]/10 px-2 py-0.5 text-[10px] font-bold text-[#38B2D1]">
                  {unreadCount} New
                </span>
              </div>

              <div className="mt-3 max-h-80 space-y-2.5 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="px-1 py-4 text-center text-xs text-[#557393]">
                    No notifications yet.
                  </p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className="flex items-start gap-3 rounded-2xl bg-[#F0FAFC] p-2.5 transition-colors hover:bg-[#E2F5F8]"
                    >
                      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#38B2D1] text-white">
                        {n.type.includes("approved") ? (
                          <CheckCircleIcon className="h-4 w-4" />
                        ) : n.type.includes("join") ? (
                          <BuildingIcon className="h-4 w-4" />
                        ) : n.type.includes("mail") ? (
                          <MailIcon className="h-4 w-4" />
                        ) : (
                          <SparklesIcon className="h-4 w-4" />
                        )}
                      </div>
                      <div className="flex-1 text-left">
                        <div className="text-xs font-bold text-[#0B1F3D]">
                          {n.title}
                        </div>
                        {n.body ? (
                          <div className="mt-0.5 text-[11px] leading-snug text-[#557393]">
                            {n.body}
                          </div>
                        ) : null}
                        <div className="mt-1 text-[9px] font-medium text-[#38B2D1]">
                          {formatRelativeTime(n.created_at)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 rounded-xl border border-[#C4EBF2] bg-[#F0FAFC] p-1 pr-1.5">
          <img
            src={profile?.avatar_url?.trim() || "/avatars/avatar-01.webp"}
            alt="User"
            className="h-7 w-7 rounded-lg object-cover"
          />
          <span className="hidden px-1 text-xs font-bold text-[#0B1F3D] md:inline-block">
            {displayName || "Member"}
          </span>
          <button
            type="button"
            title="Sign Out"
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
            className="grid h-7 w-7 place-items-center rounded-lg text-[#557393] transition-colors hover:bg-white hover:text-rose-500 disabled:opacity-60"
          >
            <LogOutIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
