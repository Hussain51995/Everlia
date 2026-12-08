"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { MetricsOverview } from "@/components/dashboard/MetricsOverview";
import { LeadFunnelBarChart } from "@/components/dashboard/charts/LeadFunnelBarChart";
import { CampaignPieChart } from "@/components/dashboard/charts/CampaignPieChart";
import { RecentActivityTable } from "@/components/dashboard/RecentActivityTable";
import { SetupReminders } from "@/components/dashboard/SetupReminders";
import {
  SparklesIcon,
  CalendarIcon,
  BuildingIcon,
  UsersIcon,
} from "@/components/ui/Icons";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { RefetchButton } from "@/components/ui/RefetchButton";
import { useAuthStore } from "@/stores/auth-store";
import { orgScopedKeys } from "@/hooks/cards/keys";
import { authKeys } from "@/hooks/auth/keys";
import { useDashboardStats } from "@/hooks/dashboard/use-dashboard-stats";

export function DashboardHome() {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const profile = useAuthStore((state) => state.profile);
  const membership = useAuthStore((state) => state.membership);
  const pendingMembership = useAuthStore((state) => state.pendingMembership);
  const isPlatformAdmin = useAuthStore((state) => state.isPlatformAdmin);
  const sessionReady = useAuthStore((state) => state.sessionReady);
  const canUseMemberOrganizations = useAuthStore(
    (state) => state.canUseMemberOrganizations
  );

  const { stats, isLoading: statsLoading } = useDashboardStats();

  const firstName = profile?.first_name?.trim() || "there";
  const orgName = membership?.organization?.name ?? "your organization";
  const industryName = membership?.organization?.industry?.name;
  const hasPersonalActivity =
    stats.metrics[0]?.value !== "0" ||
    stats.totalMailers > 0 ||
    stats.activities.length > 0;

  const userId = useAuthStore((state) => state.user?.id ?? null);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: authKeys.session() });
      await Promise.all([
        ...orgScopedKeys.map((key) =>
          queryClient.invalidateQueries({ queryKey: [...key] })
        ),
        queryClient.invalidateQueries({
          queryKey: ["notifications", userId ?? "none"],
        }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  if (!sessionReady) {
    return (
      <div className="grid min-h-[40vh] place-items-center rounded-3xl border border-[#C4EBF2] bg-white p-8">
        <ThemeLoader label="Loading workspace…" size="lg" />
      </div>
    );
  }

  if (isPlatformAdmin) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex-1 rounded-3xl border border-[#C4EBF2] bg-[#0B1F3D] p-6 shadow-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C4EBF2] bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#38B2D1] shadow-xs">
              <SparklesIcon className="h-3.5 w-3.5" />
              Platform Admin
            </span>
            <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1 text-xs text-white sm:text-sm">
              Manage industries and organizations for the Everlia platform.
            </p>
            <Link
              href="/dashboard/admin/organizations"
              className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-[#38B2D1] px-4 py-2.5 text-xs font-bold text-white shadow-md transition-all hover:bg-[#2ca0be]"
            >
              <BuildingIcon className="h-4 w-4" />
              Open Industries & Orgs
            </Link>
          </div>
          <RefetchButton onClick={handleRefresh} isRefreshing={refreshing} />
        </div>
      </div>
    );
  }

  if (
    canUseMemberOrganizations &&
    !membership &&
    !pendingMembership
  ) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="rounded-3xl border border-[#C4EBF2] bg-[#0B1F3D] p-6 shadow-sm sm:p-7">
          <h1 className="text-2xl font-black text-white sm:text-3xl">
            Welcome, {firstName}
          </h1>
          <p className="mt-2 text-sm text-white/80">
            Set up your workspace to start managing your own customers,
            campaigns, and greeting cards.
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <Link
              href="/dashboard/create-workspace"
              className="inline-flex items-center justify-center rounded-2xl bg-[#38B2D1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#43c5e6]"
            >
              Create an organization
            </Link>
            <Link
              href="/dashboard/join-organization"
              className="inline-flex items-center justify-center rounded-2xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/15"
            >
              Join an existing organization
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const cardsThisMonthLabel =
    stats.cardsThisMonth === 1
      ? "1 card this month"
      : `${stats.cardsThisMonth.toLocaleString()} cards this month`;

  return (
    <div className="space-y-6">
      <SetupReminders />

      <div className="relative overflow-hidden rounded-3xl border border-[#C4EBF2] bg-[#0B1F3D] p-6 shadow-sm sm:p-7">
        <div
          className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#38B2D1]/25 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-48 rounded-full bg-white/10 blur-3xl"
          aria-hidden
        />

        <div className="relative space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C4EBF2] bg-white px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#38B2D1] shadow-xs">
                <SparklesIcon className="h-3.5 w-3.5" />
                Live Workspace Active
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold text-white">
                <BuildingIcon className="h-3.5 w-3.5 text-[#38B2D1]" />
                {orgName}
                {industryName ? ` · ${industryName}` : ""}
              </span>
            </div>
            <div className="shrink-0">
              <RefetchButton onClick={handleRefresh} isRefreshing={refreshing} />
            </div>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-2xl font-black text-white sm:text-3xl">
                Welcome back, {firstName}
              </h1>
              <p className="mt-2 max-w-xl text-sm text-white/80">
                Automate client greetings with campaigns — the core of Everlia.
                One setup, ongoing mail for birthdays, anniversaries, and
                holidays.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-white/70">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <CalendarIcon className="h-3.5 w-3.5 text-[#38B2D1]" />
                  {statsLoading ? "…" : cardsThisMonthLabel}
                </span>
                <span className="hidden h-1 w-1 rounded-full bg-white/30 sm:inline-block" />
                <span>
                  Workspace:{" "}
                  <span className="font-bold text-[#38B2D1]">{orgName}</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Link
                href="/dashboard/customers"
                className="group inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#38B2D1] px-3.5 py-2 text-[11px] font-bold text-white shadow-md shadow-[#38B2D1]/30 transition-all hover:bg-[#43c5e6] active:scale-[0.98] sm:min-h-[42px] sm:gap-2 sm:rounded-2xl sm:px-4 sm:text-xs"
              >
                <SparklesIcon className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:rotate-6 sm:h-4 sm:w-4" />
                Start Campaign
              </Link>
              <Link
                href="/dashboard/customers?add=1"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-[11px] font-bold text-white transition hover:bg-white/15 sm:min-h-[42px] sm:rounded-2xl sm:px-3.5 sm:text-xs"
              >
                <UsersIcon className="h-3.5 w-3.5 shrink-0" />
                Add Customer
              </Link>
              <Link
                href="/dashboard/templates"
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-[11px] font-bold text-white/85 transition hover:bg-white/10 hover:text-white sm:min-h-[42px] sm:rounded-2xl sm:px-3.5 sm:text-xs"
              >
                Send one-off card
              </Link>
            </div>
          </div>
        </div>
      </div>

      {!statsLoading && !hasPersonalActivity ? (
        <div className="rounded-3xl border border-dashed border-[#C4EBF2] bg-white p-5 shadow-sm">
          <h2 className="text-base font-extrabold text-[#0B1F3D]">
            Your personal workspace is ready
          </h2>
          <p className="mt-1 text-sm text-[#557393]">
            You only see your own customers, campaigns, and cards — never
            another teammate&apos;s. Shared organization branding stays
            available in settings.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/dashboard/customers?add=1"
              className="rounded-xl bg-[#38B2D1] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#43c5e6]"
            >
              Add your first customer
            </Link>
            <Link
              href="/dashboard/campaigns/new"
              className="rounded-xl border border-[#C4EBF2] bg-white px-3.5 py-2 text-xs font-bold text-[#0B1F3D] hover:bg-[#F0FAFC]"
            >
              Create your first campaign
            </Link>
            <Link
              href="/dashboard/templates"
              className="rounded-xl border border-[#C4EBF2] bg-white px-3.5 py-2 text-xs font-bold text-[#0B1F3D] hover:bg-[#F0FAFC]"
            >
              Send your first card
            </Link>
          </div>
        </div>
      ) : null}

      <MetricsOverview metrics={stats.metrics} isLoading={statsLoading} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <RecentActivityTable
            activities={stats.activities}
            isLoading={statsLoading}
          />
        </div>
        <div className="space-y-5 xl:col-span-1">
          <CampaignPieChart
            campaigns={stats.campaigns}
            totalMailers={stats.totalMailers}
            isLoading={statsLoading}
          />
          <LeadFunnelBarChart
            funnel={stats.funnel}
            overallConversionPercent={stats.overallConversionPercent}
            isLoading={statsLoading}
          />
        </div>
      </div>
    </div>
  );
}
