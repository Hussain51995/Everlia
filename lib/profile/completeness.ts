import type { Profile } from "@/lib/types/auth";

export type ProfileCompletenessField =
  | "first_name"
  | "last_name"
  | "phone"
  | "work_email"
  | "avatar_url";

const FIELD_LABELS: Record<ProfileCompletenessField, string> = {
  first_name: "first name",
  last_name: "last name",
  phone: "phone",
  work_email: "work email",
  avatar_url: "profile photo",
};

export function getMissingProfileFields(
  profile: Profile | null | undefined
): ProfileCompletenessField[] {
  if (!profile) {
    return ["first_name", "last_name", "phone", "work_email", "avatar_url"];
  }

  const missing: ProfileCompletenessField[] = [];
  if (!profile.first_name?.trim()) missing.push("first_name");
  if (!profile.last_name?.trim()) missing.push("last_name");
  if (!profile.phone?.trim()) missing.push("phone");
  if (!profile.work_email?.trim()) missing.push("work_email");
  if (!profile.avatar_url?.trim()) missing.push("avatar_url");
  return missing;
}

export function isProfileComplete(profile: Profile | null | undefined): boolean {
  return getMissingProfileFields(profile).length === 0;
}

export function formatMissingProfileFields(
  missing: ProfileCompletenessField[]
): string {
  const labels = missing.map((field) => FIELD_LABELS[field]);
  if (labels.length === 0) return "";
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, and ${labels[labels.length - 1]}`;
}
