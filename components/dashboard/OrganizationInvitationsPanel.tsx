"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useAuthStore } from "@/stores/auth-store";
import { useToast } from "@/components/ui/Toast";
import { ThemeLoader } from "@/components/ui/ThemeLoader";

type Invitation = {
  id: string;
  organization_id: string;
  email: string | null;
  expires_at: string;
  redeemed_at: string | null;
  revoked_at: string | null;
  created_by: string | null;
};

export function OrganizationInvitationsPanel() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const activeOrganizationId = useAuthStore((s) => s.activeOrganizationId);
  const [email, setEmail] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["org-invitations", activeOrganizationId],
    enabled: Boolean(activeOrganizationId),
    queryFn: () =>
      apiClient<{ invitations: Invitation[] }>(
        `/api/organizations/${activeOrganizationId}/invitations`
      ),
  });

  const createInvitation = useMutation({
    mutationFn: async () =>
      apiClient<{
        invitation: {
          invitationId: string;
          token: string;
          expiresAt: string;
          email: string | null;
        };
      }>(`/api/organizations/${activeOrganizationId}/invitations`, {
        method: "POST",
        body: { email: email.trim() || undefined },
      }),
    onSuccess: async (data) => {
      setCreatedToken(data.invitation.token);
      setEmail("");
      await queryClient.invalidateQueries({
        queryKey: ["org-invitations", activeOrganizationId],
      });
      showToast({
        tone: "success",
        title: "Invitation created",
        description: "Share the token securely with the recipient.",
      });
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not create invitation",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  const revokeInvitation = useMutation({
    mutationFn: async (invitationId: string) =>
      apiClient(
        `/api/organizations/${activeOrganizationId}/invitations/${invitationId}/revoke`,
        { method: "POST", body: {} }
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["org-invitations", activeOrganizationId],
      });
      showToast({ tone: "success", title: "Invitation revoked" });
    },
    onError: (error) => {
      showToast({
        tone: "error",
        title: "Could not revoke invitation",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    },
  });

  if (!activeOrganizationId) return null;

  return (
    <div className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3D]">
          Invitations
        </h2>
        <p className="mt-1 text-xs text-[#557393]">
          Invite any valid email. Invites expire, can be revoked, and cannot
          bypass the one-organization rule.
        </p>
      </div>

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          createInvitation.mutate();
        }}
      >
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="optional@email.com"
          className="w-full rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-3 py-2.5 text-sm outline-none focus:border-[#38B2D1] focus:bg-white"
        />
        <button
          type="submit"
          disabled={createInvitation.isPending}
          className="rounded-xl bg-[#0B1F3D] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#163965] disabled:opacity-60"
        >
          Create invitation
        </button>
      </form>

      {createdToken ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          <div className="font-bold">One-time invitation token</div>
          <code className="mt-1 block break-all">{createdToken}</code>
        </div>
      ) : null}

      {listQuery.isLoading ? (
        <ThemeLoader label="Loading invitations…" className="py-4" />
      ) : (
        <div className="space-y-2">
          {(listQuery.data?.invitations ?? []).length === 0 ? (
            <p className="text-sm text-[#557393]">No invitations yet.</p>
          ) : (
            (listQuery.data?.invitations ?? []).map((invite) => {
              const status = invite.revoked_at
                ? "Revoked"
                : invite.redeemed_at
                  ? "Redeemed"
                  : new Date(invite.expires_at).getTime() <= Date.now()
                    ? "Expired"
                    : "Active";
              return (
                <div
                  key={invite.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-3 py-2.5"
                >
                  <div className="min-w-0 text-xs">
                    <div className="font-bold text-[#0B1F3D]">
                      {invite.email ?? "Open invitation"}
                    </div>
                    <div className="text-[#557393]">
                      {status} · expires{" "}
                      {new Date(invite.expires_at).toLocaleString()}
                    </div>
                  </div>
                  {status === "Active" ? (
                    <button
                      type="button"
                      disabled={revokeInvitation.isPending}
                      onClick={() => revokeInvitation.mutate(invite.id)}
                      className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                    >
                      Revoke
                    </button>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
