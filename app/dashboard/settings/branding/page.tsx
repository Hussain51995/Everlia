"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, apiUpload, ApiClientError } from "@/lib/api/client";
import type { OrganizationBranding } from "@/lib/types/cards";
import { useToast } from "@/components/ui/Toast";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import {
  fieldLabelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textInputClass,
} from "@/components/dashboard/campaigns/shared";

type BrandingResponse = {
  branding: OrganizationBranding;
  canEdit: boolean;
};

export default function BrandingSettingsPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [logoUrl, setLogoUrl] = useState("");
  const [senderName, setSenderName] = useState("");

  const brandingQuery = useQuery({
    queryKey: ["organization-branding"],
    queryFn: () =>
      apiClient<BrandingResponse>("/api/organization/branding"),
  });

  useEffect(() => {
    const branding = brandingQuery.data?.branding;
    if (!branding) return;
    setLogoUrl(branding.logo_url ?? "");
    setSenderName(branding.sender_display_name ?? "");
  }, [brandingQuery.data]);

  const canEdit = brandingQuery.data?.canEdit === true;

  const saveSender = useMutation({
    mutationFn: (payload: { sender_display_name: string | null }) =>
      apiClient<BrandingResponse>("/api/organization/branding", {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["organization-branding"], data);
      setSenderName(data.branding.sender_display_name ?? "");
      showToast({
        tone: "success",
        title: "Branding saved",
        description: "Sender display name updated.",
      });
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not save branding",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  const uploadLogo = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiUpload<BrandingResponse>(
        "/api/organization/branding/logo",
        formData
      );
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["organization-branding"], data);
      setLogoUrl(data.branding.logo_url ?? "");
      showToast({
        tone: "success",
        title: "Logo uploaded",
        description: "Campaign and card flows can now use this logo.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not upload logo",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  const clearLogo = useMutation({
    mutationFn: () =>
      apiClient<BrandingResponse>("/api/organization/branding/logo", {
        method: "DELETE",
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["organization-branding"], data);
      setLogoUrl(data.branding.logo_url ?? "");
      showToast({
        tone: "success",
        title: "Logo cleared",
        description: "Organization logo removed.",
      });
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not clear logo",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  if (brandingQuery.isLoading) {
    return (
      <div className="grid min-h-[40vh] place-items-center rounded-3xl border border-[#C4EBF2] bg-white">
        <ThemeLoader label="Loading branding…" />
      </div>
    );
  }

  const busy =
    saveSender.isPending || uploadLogo.isPending || clearLogo.isPending;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link
          href="/dashboard"
          className="text-xs font-bold text-[#38B2D1] hover:underline"
        >
          ← Dashboard
        </Link>
        <h1 className="mt-2 text-2xl font-black text-[#0B1F3D]">
          Organization branding
        </h1>
        <p className="mt-1 text-sm text-[#557393]">
          {canEdit
            ? "Upload your organization logo once. Campaign and send-one card flows will use it when enabled."
            : "View your organization logo. Only the organization owner can upload or change it."}
        </p>
      </div>

      <div className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm sm:p-6">
        <div>
          <p className={fieldLabelClass}>Organization logo</p>
          <p className="mt-1 text-xs text-[#557393]">
            PNG, JPEG, or WebP up to 5MB. Transparent backgrounds work best on
            the card back.
          </p>

          {logoUrl.trim() ? (
            <div className="mt-3 rounded-2xl border border-[#C4EBF2] bg-[#F8FCFD] p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#557393]">
                Current logo
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoUrl.trim()}
                alt="Organization logo preview"
                className="mt-2 h-20 w-auto max-w-full rounded-xl border border-[#C4EBF2] bg-white object-contain p-2"
              />
            </div>
          ) : (
            <p className="mt-3 text-sm text-[#557393]">No logo uploaded yet.</p>
          )}

          {canEdit ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadLogo.mutate(file);
                }}
              />
              <button
                type="button"
                className={primaryButtonClass}
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadLogo.isPending
                  ? "Uploading…"
                  : logoUrl
                    ? "Replace logo"
                    : "Upload logo"}
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={!logoUrl || busy}
                onClick={() => clearLogo.mutate()}
              >
                {clearLogo.isPending ? "Clearing…" : "Clear logo"}
              </button>
            </div>
          ) : null}
        </div>

        <form
          className="space-y-4 border-t border-[#C4EBF2] pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canEdit) return;
            saveSender.mutate({
              sender_display_name: senderName.trim() || null,
            });
          }}
        >
          <div>
            <label className={fieldLabelClass} htmlFor="sender-name">
              Default sender display name
            </label>
            <input
              id="sender-name"
              type="text"
              className={textInputClass}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Jordan Lee"
              disabled={!canEdit || busy}
            />
          </div>

          {canEdit ? (
            <button
              type="submit"
              className={primaryButtonClass}
              disabled={busy}
            >
              {saveSender.isPending ? "Saving…" : "Save sender name"}
            </button>
          ) : null}
        </form>
      </div>
    </div>
  );
}
