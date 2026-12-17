"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api/client";
import { adminKeys } from "@/hooks/admin/keys";
import type {
  ConnectionTestStatus,
  MailProviderAdminCard,
} from "@/lib/mail/provider-admin";

export type MailProviderAdminResponse = {
  active: {
    slug: string;
    name: string;
    environment: string;
    executionModeLabel: string;
    updatedAt: string | null;
  } | null;
  providers: MailProviderAdminCard[];
  connectionTest: ConnectionTestStatus;
  schema: { thanksIoRegistered: boolean; atomicSwitchAvailable: boolean };
  lastSwitch: {
    at: string;
    previousProvider: string | null;
    requestedProvider: string | null;
    resultingProvider: string | null;
    result: string;
    actorUserId: string;
  } | null;
  note?: string;
};

export type MailSubmissionReviewRow = {
  id: string;
  greetingCardId: string;
  providerSlug: string | null;
  providerName: string | null;
  providerMailId: string | null;
  state: string | null;
  failureReason: string;
  createdAt: string;
  updatedAt: string;
  campaignId: string | null;
  campaignMailingId: string | null;
  manualInvestigationRequired: boolean;
};

export function useMailProviderAdmin() {
  return useQuery({
    queryKey: adminKeys.mailProvider(),
    queryFn: () => apiClient<MailProviderAdminResponse>("/api/admin/mail-provider"),
  });
}

export function useSwitchMailProvider() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (providerSlug: "postgrid" | "thanksio") =>
      apiClient<{
        idempotent: boolean;
        previousProvider: string | null;
        requestedProvider: string;
        resultingProvider: string;
        environment: string;
      }>("/api/admin/mail-provider", {
        method: "PATCH",
        body: { provider_slug: providerSlug },
      }),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: adminKeys.mailProvider() });
    },
  });
}

export function useThanksIoConnectionCheck() {
  return useMutation({
    mutationFn: () =>
      apiClient<{
        authenticated: true;
        accountTestMode: boolean | "unverified";
        productionReady: false;
        estimate: {
          totalCostInCents: number | null;
          coveredByBalance: boolean | null;
        } | null;
        message: string;
      }>("/api/admin/mail-provider", { method: "POST" }),
  });
}

export function useMailSubmissionReview(filters: {
  state: string;
  provider: string;
  q: string;
  page: number;
}) {
  const params = new URLSearchParams({
    state: filters.state,
    page: String(filters.page),
  });
  if (filters.provider) params.set("provider", filters.provider);
  if (filters.q) params.set("q", filters.q);
  return useQuery({
    queryKey: adminKeys.mailSubmissions(params.toString()),
    queryFn: () =>
      apiClient<{
        submissions: MailSubmissionReviewRow[];
        page: number;
        pageSize: number;
        total: number;
      }>(`/api/admin/mail-submissions?${params.toString()}`),
  });
}

export function useReconcileMailSubmission() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      id: string;
      body:
        | { action: "refresh_status" }
        | { action: "attach_order"; providerMailId: string };
    }) =>
      apiClient<{ ok: true }>(`/api/admin/mail-submissions/${input.id}/reconcile`, {
        method: "POST",
        body: input.body,
      }),
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: adminKeys.mailSubmissions() });
    },
  });
}
