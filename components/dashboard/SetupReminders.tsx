"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth-store";
import {
  formatMissingProfileFields,
  getMissingProfileFields,
} from "@/lib/profile/completeness";
import type { OrganizationBranding } from "@/lib/types/cards";
import { AlertCircleIcon } from "@/components/ui/Icons";

export function SetupReminders() {
  const profile = useAuthStore((s) => s.profile);
  const membership = useAuthStore((s) => s.membership);
  const activeOrganizationId = useAuthStore((s) => s.activeOrganizationId);
  const sessionReady = useAuthStore((s) => s.sessionReady);

  const isOwner = membership?.role === "owner";

  const brandingQuery = useQuery({
    queryKey: ["organization-branding"],
    enabled: sessionReady && isOwner && Boolean(activeOrganizationId),
    queryFn: () =>
      apiClient<{ branding: OrganizationBranding; canEdit?: boolean }>(
        "/api/organization/branding"
      ),
    staleTime: 30_000,
  });

  if (!sessionReady || !membership) return null;

  const missingProfile = getMissingProfileFields(profile);
  const showProfileReminder = missingProfile.length > 0;
  const logoMissing =
    isOwner &&
    brandingQuery.isSuccess &&
    !brandingQuery.data.branding.logo_url?.trim();
  const showLogoReminder = Boolean(logoMissing);

  if (!showProfileReminder && !showLogoReminder) return null;

  return (
    <div className="space-y-3">
      {showLogoReminder ? (
        <div className="flex flex-col gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-amber-950">
                Upload your organization logo
              </p>
              <p className="mt-1 text-xs text-amber-900/80 sm:text-sm">
                As the organization owner, add a logo so campaigns and send-one
                cards can show your branding on the card back.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/settings/branding"
            className="inline-flex shrink-0 items-center justify-center rounded-2xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700"
          >
            Upload logo
          </Link>
        </div>
      ) : null}

      {showProfileReminder ? (
        <div className="flex flex-col gap-3 rounded-3xl border border-[#C4EBF2] bg-[#F0FAFC] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex min-w-0 items-start gap-3">
            <AlertCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#38B2D1]" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[#0B1F3D]">
                Complete your profile
              </p>
              <p className="mt-1 text-xs text-[#557393] sm:text-sm">
                Add your {formatMissingProfileFields(missingProfile)} so card
                backs and your dashboard show the right contact details
                {isOwner ? " for your campaigns" : ""}.
              </p>
            </div>
          </div>
          <Link
            href="/dashboard/settings/profile"
            className="inline-flex shrink-0 items-center justify-center rounded-2xl bg-[#38B2D1] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#2ca0be]"
          >
            Update profile
          </Link>
        </div>
      ) : null}
    </div>
  );
}
