"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, apiUpload, ApiClientError } from "@/lib/api/client";
import { HEADSHOT_LAYOUT, POSTCARD_DPI } from "@/lib/artwork/types";
import {
  IMAGE_UPLOAD_ACCEPT,
  IMAGE_UPLOAD_MAX_MB,
  validateClientImageFile,
} from "@/lib/storage/image-requirements";
import type { Profile } from "@/lib/types/auth";
import { useAuthStore } from "@/stores/auth-store";
import { useChangePassword } from "@/hooks/auth";
import { changePasswordSchema } from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";
import { useToast } from "@/components/ui/Toast";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { ImageUploadGuidelines } from "@/components/dashboard/settings/ImageUploadGuidelines";
import {
  fieldLabelClass,
  primaryButtonClass,
  secondaryButtonClass,
  textInputClass,
} from "@/components/dashboard/campaigns/shared";

const FALLBACK_AVATAR = "/avatars/avatar-01.webp";

type ProfileResponse = { profile: Profile | null };

export default function ProfileSettingsPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const setSession = useAuthStore((s) => s.setSession);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const changePassword = useChangePassword();

  const profileQuery = useQuery({
    queryKey: ["profile"],
    queryFn: () => apiClient<ProfileResponse>("/api/profile"),
  });

  useEffect(() => {
    const profile = profileQuery.data?.profile;
    if (!profile) return;
    setFirstName(profile.first_name ?? "");
    setLastName(profile.last_name ?? "");
    setPhone(profile.phone ?? "");
    setWorkEmail(profile.work_email ?? "");
    setAvatarUrl(profile.avatar_url?.trim() || null);
  }, [profileQuery.data]);

  const syncSessionProfile = (profile: Profile | null) => {
    const state = useAuthStore.getState();
    if (!state.user) return;
    setSession({
      user: state.user,
      profile,
      membership: state.membership,
      memberships: state.memberships,
      pendingMembership: state.pendingMembership,
      activeOrganizationId: state.activeOrganizationId,
      isPlatformAdmin: state.isPlatformAdmin,
      canUseMemberOrganizations: state.canUseMemberOrganizations,
      emailVerified: state.emailVerified,
    });
  };

  const saveProfile = useMutation({
    mutationFn: () =>
      apiClient<ProfileResponse>("/api/profile", {
        method: "PATCH",
        body: {
          first_name: firstName.trim() || null,
          last_name: lastName.trim() || null,
          phone: phone.trim() || null,
          work_email: workEmail.trim() || null,
        },
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["profile"], data);
      syncSessionProfile(data.profile);
      showToast({
        tone: "success",
        title: "Profile saved",
        description: "Your contact details were updated.",
      });
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not save profile",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  const uploadAvatar = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      return apiUpload<ProfileResponse>("/api/profile/avatar", formData);
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["profile"], data);
      setAvatarUrl(data.profile?.avatar_url?.trim() || null);
      syncSessionProfile(data.profile);
      showToast({
        tone: "success",
        title: "Avatar updated",
        description: "Your profile photo was uploaded.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not upload avatar",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  const clearAvatar = useMutation({
    mutationFn: () =>
      apiClient<ProfileResponse>("/api/profile/avatar", {
        method: "DELETE",
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(["profile"], data);
      setAvatarUrl(null);
      syncSessionProfile(data.profile);
      showToast({
        tone: "success",
        title: "Avatar cleared",
        description: "Your profile photo was removed.",
      });
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not clear avatar",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  if (profileQuery.isLoading) {
    return (
      <div className="grid min-h-[40vh] place-items-center rounded-3xl border border-[#C4EBF2] bg-white">
        <ThemeLoader label="Loading profile…" />
      </div>
    );
  }

  const busy =
    saveProfile.isPending || uploadAvatar.isPending || clearAvatar.isPending;

  const handleHeadshotFileChange = (file: File | undefined) => {
    if (!file) return;
    const validationError = validateClientImageFile(file, "Headshot photo");
    if (validationError) {
      showToast({
        tone: "error",
        title: "Invalid headshot file",
        description: validationError,
      });
      return;
    }
    uploadAvatar.mutate(file);
  };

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
          Your profile
        </h1>
        <p className="mt-1 text-sm text-[#557393]">
          Update your headshot and contact details. Postcard backs and recipient
          greeting pages use your headshot, name, phone, and work email from
          this profile.
        </p>
      </div>

      <div className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm sm:p-6">
        <div>
          <p className={fieldLabelClass}>Profile photo (Headshot)</p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={avatarUrl || FALLBACK_AVATAR}
              alt="Profile headshot preview"
              className="h-20 w-20 rounded-full object-cover object-center ring-2 ring-[#C4EBF2]"
            />
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_UPLOAD_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  handleHeadshotFileChange(file);
                }}
              />
              <button
                type="button"
                className={primaryButtonClass}
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                {uploadAvatar.isPending
                  ? "Uploading…"
                  : avatarUrl
                    ? "Replace photo"
                    : "Upload photo"}
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={!avatarUrl || busy}
                onClick={() => clearAvatar.mutate()}
              >
                {clearAvatar.isPending ? "Clearing…" : "Clear photo"}
              </button>
            </div>
          </div>

          <ImageUploadGuidelines
            title="Headshot photo requirements"
            specs={[
              {
                label: "Accepted file types",
                value: "PNG, JPEG (.jpg / .jpeg), or WebP (no SVG or GIF)",
              },
              {
                label: "Maximum file size",
                value: `Up to ${IMAGE_UPLOAD_MAX_MB} MB`,
              },
              {
                label: "Recommended dimensions",
                value: `Square (1:1), minimum ${HEADSHOT_LAYOUT.photoSize} × ${HEADSHOT_LAYOUT.photoSize} px (500 × 500 px – 1000 × 1000 px ideal)`,
              },
              {
                label: "Print crop & shape",
                value: `Center-cropped into a ${HEADSHOT_LAYOUT.photoSize} × ${HEADSHOT_LAYOUT.photoSize} px circle (${POSTCARD_DPI} DPI) on postcard backs`,
              },
            ]}
            tips={[
              "Center your face and leave a little space above your head and around your shoulders so the circular crop does not clip edges.",
              "Avoid blurry, low-resolution thumbnails below 420 px — they can look pixelated when printed.",
              "This headshot appears on mailed postcard backs, recipient greeting pages, and your dashboard profile.",
            ]}
          />
        </div>

        <form
          className="space-y-4 border-t border-[#C4EBF2] pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            saveProfile.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={fieldLabelClass} htmlFor="first-name">
                First name
              </label>
              <input
                id="first-name"
                className={textInputClass}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="last-name">
                Last name
              </label>
              <input
                id="last-name"
                className={textInputClass}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="phone">
                Phone
              </label>
              <input
                id="phone"
                type="tel"
                className={textInputClass}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={busy}
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="work-email">
                Work email
              </label>
              <input
                id="work-email"
                type="email"
                className={textInputClass}
                value={workEmail}
                onChange={(e) => setWorkEmail(e.target.value)}
                disabled={busy}
              />
            </div>
          </div>

          <button
            type="submit"
            className={primaryButtonClass}
            disabled={busy}
          >
            {saveProfile.isPending ? "Saving…" : "Save profile"}
          </button>
        </form>
      </div>

      <div className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-extrabold text-[#0B1F3D]">
            Change password
          </h2>
          <p className="mt-1 text-xs text-[#557393]">
            Verify your current password to set a new password for your account.
          </p>
        </div>

        <form
          className="space-y-4 border-t border-[#C4EBF2] pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            setPasswordError(null);

            const parsed = changePasswordSchema.safeParse({
              currentPassword,
              password: newPassword,
              confirmPassword,
            });
            if (!parsed.success) {
              setPasswordError(firstZodError(parsed.error, "Invalid password"));
              return;
            }

            changePassword.mutate(parsed.data, {
              onSuccess: () => {
                setCurrentPassword("");
                setNewPassword("");
                setConfirmPassword("");
                showToast({
                  tone: "success",
                  title: "Password changed",
                  description: "Your account password has been updated.",
                });
              },
              onError: (error) => {
                setPasswordError(
                  error instanceof ApiClientError
                    ? error.message
                    : "Unable to change password. Please try again."
                );
              },
            });
          }}
        >
          {passwordError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
              {passwordError}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={fieldLabelClass} htmlFor="current-password">
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                className={textInputClass}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={changePassword.isPending}
                required
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="new-password">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Min. 8 characters"
                className={textInputClass}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={changePassword.isPending}
                required
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="confirm-new-password">
                Confirm new password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Repeat new password"
                className={textInputClass}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={changePassword.isPending}
                required
              />
            </div>
          </div>

          <button
            type="submit"
            className={primaryButtonClass}
            disabled={changePassword.isPending}
          >
            {changePassword.isPending ? "Updating…" : "Update password"}
          </button>
        </form>
      </div>
    </div>
  );
}
