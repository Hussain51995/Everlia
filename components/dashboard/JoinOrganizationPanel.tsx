"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient, ApiClientError } from "@/lib/api/client";
import { useToast } from "@/components/ui/Toast";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import {
  AlertCircleIcon,
  BuildingIcon,
  SearchIcon,
} from "@/components/ui/Icons";
import { authKeys } from "@/hooks/auth/keys";
import type { DiscoverableOrganization } from "@/lib/types/auth";
import { joinPolicyLabel } from "@/components/auth/signup/shared";
import { useAcceptInvitation } from "@/hooks/auth";

type SearchResponse = {
  organizations: DiscoverableOrganization[];
  totalCount: number;
  limit: number;
  offset: number;
  query: string;
};

const PAGE_SIZE = 10;

export function JoinOrganizationPanel() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [invitationToken, setInvitationToken] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const acceptInvitation = useAcceptInvitation();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedQuery(input.trim());
    }, 300);
    return () => window.clearTimeout(handle);
  }, [input]);

  const searchQuery = useInfiniteQuery({
    queryKey: ["org-discovery-search", debouncedQuery, PAGE_SIZE],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        q: debouncedQuery,
        limit: String(PAGE_SIZE),
        offset: String(pageParam),
      });
      return apiClient<SearchResponse>(
        `/api/organizations/search?${params.toString()}`
      );
    },
    getNextPageParam: (lastPage) => {
      const nextOffset = lastPage.offset + lastPage.organizations.length;
      return nextOffset < lastPage.totalCount ? nextOffset : undefined;
    },
  });

  const requestMembership = useMutation({
    mutationFn: async (organizationId: string) =>
      apiClient<{
        activation: string;
        organizationName: string;
        message: string;
      }>("/api/onboarding/request-membership", {
        method: "POST",
        body: { organizationId },
      }),
    onSuccess: async (data) => {
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: authKeys.session() });
      showToast({
        tone: data.activation === "pending" ? "info" : "success",
        title:
          data.activation === "pending"
            ? "Join request submitted"
            : `Joined ${data.organizationName}`,
        description: data.message,
      });
    },
    onError: (error) => {
      setFormError(
        error instanceof ApiClientError
          ? error.message
          : "Failed to request membership"
      );
    },
  });

  const organizations = useMemo(
    () => searchQuery.data?.pages.flatMap((page) => page.organizations) ?? [],
    [searchQuery.data]
  );
  const totalCount = searchQuery.data?.pages[0]?.totalCount ?? 0;

  useEffect(() => {
    if (
      !searchQuery.hasNextPage ||
      searchQuery.isFetchingNextPage ||
      searchQuery.isLoading
    ) {
      return;
    }
    const node = loadMoreRef.current;
    const root = scrollRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void searchQuery.fetchNextPage();
        }
      },
      { root, rootMargin: "80px", threshold: 0.1 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [searchQuery]);

  return (
    <div className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm">
      {formError ? (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700">
          <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-[#0B1F3D]">
          Search organizations
        </label>
        <div className="relative mt-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#557393]">
            <SearchIcon className="h-4 w-4" />
          </span>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search by organization name or city"
            className="w-full rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] py-3 pl-9 pr-3 text-sm font-medium text-[#0B1F3D] outline-none focus:border-[#38B2D1] focus:bg-white"
          />
        </div>
        <p className="mt-1.5 text-[11px] text-[#557393]">
          Search active company workspaces in your industry and request to join.
          No domain is required.
        </p>
      </div>

      {searchQuery.isLoading ? (
        <ThemeLoader label="Searching organizations…" className="py-8" />
      ) : searchQuery.isError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-700">
          {searchQuery.error instanceof ApiClientError
            ? searchQuery.error.message
            : "Unable to search organizations right now."}
        </div>
      ) : organizations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#C4EBF2] bg-[#F0FAFC] px-4 py-8 text-center">
          <BuildingIcon className="mx-auto h-8 w-8 text-[#38B2D1]" />
          <p className="mt-2 text-sm font-semibold text-[#0B1F3D]">
            No organizations found
          </p>
          <p className="mt-1 text-xs text-[#557393]">
            Try another name, or create your own workspace instead.
          </p>
          <Link
            href="/dashboard/create-workspace"
            className="mt-3 inline-flex text-xs font-bold text-[#38B2D1] hover:underline"
          >
            Create your own organization →
          </Link>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[11px] font-medium text-[#557393]">
            Showing {organizations.length} of {totalCount}
          </p>
          <div
            ref={scrollRef}
            className="max-h-80 space-y-2 overflow-y-auto pr-1"
          >
            {organizations.map((org) => (
              <div
                key={org.id}
                className="flex items-center gap-3 rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-3.5 py-3"
              >
                <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-white">
                  {org.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={org.logoUrl}
                      alt=""
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <BuildingIcon className="h-5 w-5 text-[#38B2D1]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#0B1F3D]">
                    {org.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#557393]">
                    {org.industryName}
                    {org.publicCity ? ` · ${org.publicCity}` : ""}
                    {` · ${joinPolicyLabel(org.joinPolicy)}`}
                  </div>
                  {org.publicDescription ? (
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#557393]">
                      {org.publicDescription}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={requestMembership.isPending}
                  onClick={() => requestMembership.mutate(org.id)}
                  className="shrink-0 rounded-xl bg-[#38B2D1] px-3 py-2 text-xs font-bold text-white hover:bg-[#43c5e6] disabled:opacity-60"
                >
                  Request to join
                </button>
              </div>
            ))}
            <div ref={loadMoreRef} className="h-4 w-full" />
            {searchQuery.isFetchingNextPage ? (
              <div className="py-2 text-center text-xs text-[#557393]">
                Loading more…
              </div>
            ) : null}
            {!searchQuery.hasNextPage ? (
              <p className="pb-1 text-center text-[11px] text-[#557393]">
                End of results
              </p>
            ) : null}
          </div>
        </div>
      )}

      <div className="border-t border-[#C4EBF2] pt-4">
        <button
          type="button"
          onClick={() => setShowInvite((value) => !value)}
          className="text-xs font-bold text-[#38B2D1] hover:underline"
        >
          {showInvite ? "Hide invitation entry" : "I have an invitation token"}
        </button>
        {showInvite ? (
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              value={invitationToken}
              onChange={(e) => setInvitationToken(e.target.value)}
              placeholder="Paste invitation token"
              className="w-full rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-3 py-2.5 text-sm font-medium text-[#0B1F3D] outline-none focus:border-[#38B2D1] focus:bg-white"
              autoComplete="off"
            />
            <button
              type="button"
              disabled={
                acceptInvitation.isPending || !invitationToken.trim()
              }
              onClick={() => {
                setFormError(null);
                acceptInvitation.mutate(
                  { invitationToken: invitationToken.trim() },
                  {
                    onSuccess: async (data) => {
                      await queryClient.invalidateQueries({
                        queryKey: authKeys.session(),
                      });
                      showToast({
                        tone: "success",
                        title: "Invitation accepted",
                        description: data.organizationName,
                      });
                    },
                    onError: (error) => {
                      setFormError(
                        error instanceof ApiClientError
                          ? error.message
                          : "Unable to accept invitation"
                      );
                    },
                  }
                );
              }}
              className="shrink-0 rounded-xl bg-[#0B1F3D] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#16345f] disabled:opacity-60"
            >
              Accept invitation
            </button>
          </div>
        ) : null}
      </div>

      <div className="rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] px-4 py-3 text-center">
        <p className="text-xs text-[#557393]">
          Don&apos;t see your organization?
        </p>
        <Link
          href="/dashboard/create-workspace"
          className="mt-1 inline-flex text-xs font-bold text-[#38B2D1] hover:underline"
        >
          Create your own organization
        </Link>
      </div>
    </div>
  );
}
