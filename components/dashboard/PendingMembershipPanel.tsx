"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/components/ui/Toast";
import { authKeys } from "@/hooks/auth/keys";
import { BuildingIcon } from "@/components/ui/Icons";

export function PendingMembershipPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const pending = useAuthStore((state) => state.pendingMembership);

  const withdraw = useMutation({
    mutationFn: async () =>
      apiClient("/api/onboarding/withdraw-membership-request", {
        method: "POST",
        body: { membershipId: pending?.id },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authKeys.session() });
      showToast({
        tone: "success",
        title: "Join request withdrawn",
        description:
          "You can search for another organization or create your own.",
      });
      router.push("/dashboard/join-organization");
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not withdraw request",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  if (!pending) {
    return (
      <div className="rounded-3xl border border-[#C4EBF2] bg-white p-6 text-sm text-[#557393]">
        You do not have a pending join request.
      </div>
    );
  }

  const submitted = pending.created_at
    ? new Date(pending.created_at).toLocaleString()
    : "Recently";

  return (
    <div className="mx-auto max-w-xl space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#F0FAFC] text-[#38B2D1]">
          <BuildingIcon className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-[#0B1F3D]">
            Your request has been sent
          </h1>
          <p className="mt-1 text-sm text-[#557393]">
            An organization administrator must approve your request before you
            can access the workspace. This status is saved across refreshes and
            future sign-ins.
          </p>
        </div>
      </div>

      <dl className="grid gap-3 rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] p-4 text-sm">
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[#557393]">
            Organization
          </dt>
          <dd className="mt-0.5 font-semibold text-[#0B1F3D]">
            {pending.organization?.name ?? "Organization"}
            {pending.organization?.industry?.name
              ? ` · ${pending.organization.industry.name}`
              : ""}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[#557393]">
            Status
          </dt>
          <dd className="mt-0.5 font-semibold text-amber-700">Pending approval</dd>
        </div>
        <div>
          <dt className="text-[11px] font-bold uppercase tracking-wider text-[#557393]">
            Submitted
          </dt>
          <dd className="mt-0.5 font-semibold text-[#0B1F3D]">{submitted}</dd>
        </div>
      </dl>

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={withdraw.isPending}
          onClick={() => {
            if (
              !window.confirm(
                "Withdraw this join request? You will be able to select another organization."
              )
            ) {
              return;
            }
            withdraw.mutate();
          }}
          className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
        >
          {withdraw.isPending ? "Withdrawing…" : "Withdraw request"}
        </button>
        <button
          type="button"
          disabled={withdraw.isPending}
          onClick={() => {
            if (
              !window.confirm(
                "Withdraw your pending request and return to organization selection?"
              )
            ) {
              return;
            }
            withdraw.mutate();
          }}
          className="rounded-xl bg-[#38B2D1] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#43c5e6] disabled:opacity-60"
        >
          Return to organization selection
        </button>
      </div>
    </div>
  );
}
