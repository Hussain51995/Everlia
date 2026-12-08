"use client";

import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api/client";
import { formatOrganizationBrandLine } from "@/lib/cards/organization-brand-line";
import type { OrganizationBranding } from "@/lib/types/cards";

type Props = {
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
};

export function OrganizationBrandingToggle({
  checked,
  onCheckedChange,
}: Props) {
  const membership = useAuthStore((s) => s.membership);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const orgBrandLine =
    formatOrganizationBrandLine(
      membership?.organization?.name,
      membership?.organization?.industry?.name
    ) ?? null;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiClient<{ branding: OrganizationBranding }>("/api/organization/branding")
      .then((data) => {
        if (!cancelled) setLogoUrl(data.branding.logo_url?.trim() || null);
      })
      .catch(() => {
        if (!cancelled) setLogoUrl(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#C4EBF2] bg-[#F8FCFD] p-4">
        <p className="text-xs text-[#557393]">Checking branding…</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#C4EBF2] bg-[#F8FCFD] p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="mt-1 h-4 w-4 rounded border-[#C4EBF2] text-[#38B2D1] focus:ring-[#38B2D1]"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-3">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt=""
                className="h-10 w-10 shrink-0 rounded-lg border border-[#C4EBF2] bg-white object-contain p-0.5"
              />
            ) : (
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-dashed border-[#C4EBF2] bg-white text-[10px] font-bold text-[#557393]">
                Logo
              </span>
            )}
            <span>
              <span className="block text-sm font-bold text-[#0B1F3D]">
                Add organization branding on the back
              </span>
              <span className="mt-0.5 block text-xs text-[#557393]">
                Places your org logo and name/industry line above the sender
                details on mailed cards.
              </span>
              {orgBrandLine ? (
                <span className="mt-1 block text-xs font-semibold text-[#0B1F3D]">
                  Preview: {orgBrandLine}
                </span>
              ) : null}
              {!logoUrl ? (
                <span className="mt-1 block text-xs text-[#557393]">
                  No logo yet —{" "}
                  <a
                    href="/dashboard/settings/branding"
                    className="font-bold text-[#38B2D1] hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    upload one in branding settings
                  </a>
                  . Org name/industry can still appear.
                </span>
              ) : null}
            </span>
          </span>
        </span>
      </label>
    </div>
  );
}
