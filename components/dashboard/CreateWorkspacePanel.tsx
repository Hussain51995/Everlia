"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useIndustries } from "@/hooks/auth";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/components/ui/Toast";
import { authKeys } from "@/hooks/auth/keys";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import type { SessionPayload } from "@/lib/types/auth";
import Link from "next/link";

export function CreateWorkspacePanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const industriesQuery = useIndustries();
  const profile = useAuthStore((s) => s.profile);
  const membership = useAuthStore((s) => s.membership);
  const setSession = useAuthStore((s) => s.setSession);

  const suggestedName = useMemo(() => {
    const name = [profile?.first_name, profile?.last_name]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ");
    return name || "My workspace";
  }, [profile?.first_name, profile?.last_name]);

  const [industryId, setIndustryId] = useState<string>("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const createWorkspace = useMutation({
    mutationFn: async () =>
      apiClient<{
        organizationId: string;
        organizationName: string;
        session: SessionPayload | null;
      }>("/api/onboarding/provision-independent", {
        method: "POST",
        body: {
          industryId,
          displayName: workspaceName.trim() || suggestedName,
        },
      }),
    onSuccess: async (data) => {
      if (data.session) {
        setSession(data.session);
        queryClient.setQueryData(authKeys.session(), data.session);
      } else {
        await queryClient.invalidateQueries({ queryKey: authKeys.session() });
      }
      showToast({
        tone: "success",
        title: "Workspace created",
        description: data.organizationName,
      });
      router.push("/dashboard");
      router.refresh();
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiClientError
          ? error.message
          : "Unable to create workspace"
      );
    },
  });

  if (membership) {
    return (
      <div className="rounded-3xl border border-[#C4EBF2] bg-white p-6 text-sm text-[#557393]">
        You already belong to an organization.
      </div>
    );
  }

  if (industriesQuery.isLoading) {
    return <ThemeLoader label="Loading industries…" className="py-10" />;
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!industryId) {
      setFormError("Select an industry");
      return;
    }
    createWorkspace.mutate();
  };

  return (
    <form
      onSubmit={onSubmit}
      className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm"
    >
      {formError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
          {formError}
        </div>
      ) : null}

      <p className="text-sm text-[#557393]">
        Start your own workspace as an independent professional or business. A
        registered business name is not required.
      </p>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F3D]">
          Industry
        </label>
        <select
          value={industryId}
          onChange={(e) => setIndustryId(e.target.value)}
          className="mt-1 w-full rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-3 py-3 text-sm font-medium text-[#0B1F3D] outline-none focus:border-[#38B2D1] focus:bg-white"
          required
        >
          <option value="">Select industry</option>
          {(industriesQuery.data ?? []).map((industry) => (
            <option key={industry.id} value={industry.id}>
              {industry.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F3D]">
          Organization or workspace name
        </label>
        <input
          value={workspaceName}
          onChange={(e) => setWorkspaceName(e.target.value)}
          placeholder={suggestedName}
          className="mt-1 w-full rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-3 py-3 text-sm font-medium text-[#0B1F3D] outline-none focus:border-[#38B2D1] focus:bg-white"
        />
        <p className="mt-1.5 text-[11px] text-[#557393]">
          Leave blank to use “{suggestedName}”.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/dashboard/join-organization"
          className="text-xs font-bold text-[#38B2D1] hover:underline"
        >
          Prefer to join an existing organization?
        </Link>
        <button
          type="submit"
          disabled={createWorkspace.isPending}
          className="rounded-xl bg-[#38B2D1] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#43c5e6] disabled:opacity-60"
        >
          {createWorkspace.isPending ? "Creating…" : "Create workspace"}
        </button>
      </div>
    </form>
  );
}
