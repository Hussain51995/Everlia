"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowIcon,
  BuildingIcon,
  SearchIcon,
} from "@/components/ui/Icons";
import type { DiscoverableOrganizationSummary } from "@/lib/types/onboarding";
import type { SignupIntent } from "@/stores/auth-store";
import { OrganizationCard } from "@/components/auth/signup/OrganizationCard";
import { apiClient, ApiClientError } from "@/lib/api/client";
import {
  FormError,
  InfoBanner,
  fieldLabelClass,
  primaryButtonClass,
  secondaryButtonClass,
  Spinner,
  textInputNoIconClass,
} from "@/components/auth/signup/shared";

type DiscoverSearchResponse = {
  organizations: DiscoverableOrganizationSummary[];
  totalCount: number;
  limit: number;
  offset: number;
  query: string;
};

type WorkspaceStepProps = {
  industryId: string | null;
  industryName: string | null;
  email: string;
  selectedOrg: DiscoverableOrganizationSummary | null;
  invitationToken: string;
  intent: SignupIntent | null;
  workspaceName: string;
  suggestedWorkspaceName: string;
  workEmail: string;
  error: string | null;
  isSubmitting: boolean;
  onWorkspaceNameChange: (name: string) => void;
  onWorkEmailChange: (email: string) => void;
  onSelectOrg: (org: DiscoverableOrganizationSummary) => void;
  onInvitationTokenChange: (token: string) => void;
  onChooseIntent: (intent: SignupIntent) => void;
  onSubmit: () => void;
  onBack: () => void;
};

const PAGE_SIZE = 20;

export function WorkspaceStep({
  industryId,
  industryName,
  email,
  selectedOrg,
  invitationToken,
  intent,
  workspaceName,
  suggestedWorkspaceName,
  workEmail,
  error,
  isSubmitting,
  onWorkspaceNameChange,
  onWorkEmailChange,
  onSelectOrg,
  onInvitationTokenChange,
  onChooseIntent,
  onSubmit,
  onBack,
}: WorkspaceStepProps) {
  const [showInviteField, setShowInviteField] = useState(
    intent === "invitation" || Boolean(invitationToken)
  );
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [organizations, setOrganizations] = useState<
    DiscoverableOrganizationSummary[]
  >([]);
  const [totalCount, setTotalCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const requestIdRef = useRef(0);

  const createSelected = intent === "independent";
  const joinSelected = intent === "join" || intent === "invitation";
  const hasMore = organizations.length < totalCount;

  useEffect(() => {
    const handle = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(handle);
  }, [searchInput]);

  const fetchPage = useCallback(
    async (pageOffset: number, replace: boolean) => {
      if (!industryId || !email.trim()) return;

      const requestId = ++requestIdRef.current;
      if (replace) {
        setIsLoading(true);
        setSearchError(null);
      } else {
        setIsLoadingMore(true);
      }

      try {
        const data = await apiClient<DiscoverSearchResponse>(
          "/api/onboarding/discover-search",
          {
            method: "POST",
            body: {
              industryId,
              email,
              q: debouncedQuery,
              limit: PAGE_SIZE,
              offset: pageOffset,
            },
          }
        );

        if (requestId !== requestIdRef.current) return;

        setTotalCount(data.totalCount);
        setOffset(pageOffset + data.organizations.length);
        setOrganizations((prev) =>
          replace ? data.organizations : [...prev, ...data.organizations]
        );
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setSearchError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to search organizations"
        );
        if (replace) {
          setOrganizations([]);
          setTotalCount(0);
          setOffset(0);
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
          setIsLoadingMore(false);
        }
      }
    },
    [debouncedQuery, email, industryId]
  );

  useEffect(() => {
    if (!joinSelected || !industryId || !email.trim()) return;
    setOrganizations([]);
    setTotalCount(0);
    setOffset(0);
    void fetchPage(0, true);
  }, [joinSelected, industryId, email, debouncedQuery, fetchPage]);

  useEffect(() => {
    if (!joinSelected || !hasMore || isLoading || isLoadingMore) return;
    const node = loadMoreRef.current;
    const root = scrollRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void fetchPage(offset, false);
        }
      },
      { root, rootMargin: "80px", threshold: 0.1 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [
    fetchPage,
    hasMore,
    isLoading,
    isLoadingMore,
    joinSelected,
    offset,
  ]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <FormError message={error} />

      <div>
        <h2 className="text-lg font-extrabold text-[#0B1F3D]">
          Set up your workspace
        </h2>
        <p className="mt-1 text-sm text-[#557393]">
          Choose how you want to get started
          {industryName ? ` in ${industryName}` : ""}.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <PathButton
          active={createSelected}
          title="Create an organization"
          description="Start your own company workspace. Others in your industry can request to join."
          onClick={() => onChooseIntent("independent")}
        />
        <PathButton
          active={joinSelected}
          title="Join an existing organization"
          description="Search for a company and request to join their team."
          onClick={() => onChooseIntent("join")}
        />
      </div>

      {createSelected || joinSelected ? (
        <div>
          <label htmlFor="work-email" className={fieldLabelClass}>
            Work email{" "}
            <span className="font-medium normal-case tracking-normal text-[#557393]">
              (optional)
            </span>
          </label>
          <input
            id="work-email"
            type="email"
            value={workEmail}
            onChange={(e) => onWorkEmailChange(e.target.value)}
            placeholder="you@company.com"
            className={textInputNoIconClass}
            autoComplete="email"
          />
        </div>
      ) : null}

      {createSelected ? (
        <div className="space-y-3 rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] p-4">
          <InfoBanner>
            You become the Owner of this company workspace. It will appear in
            Join search so teammates can request membership. A registered
            business domain is not required.
          </InfoBanner>
          {industryName ? (
            <p className="text-xs font-semibold text-[#557393]">
              Industry:{" "}
              <span className="text-[#0B1F3D]">{industryName}</span>
            </p>
          ) : null}
          <div>
            <label htmlFor="workspace-name" className={fieldLabelClass}>
              Organization or workspace name
            </label>
            <input
              id="workspace-name"
              value={workspaceName}
              onChange={(e) => onWorkspaceNameChange(e.target.value)}
              placeholder={suggestedWorkspaceName || "Jordan Lee"}
              className={textInputNoIconClass}
              autoComplete="organization"
            />
            <p className="mt-1.5 text-[11px] text-[#557393]">
              Leave blank to use “{suggestedWorkspaceName || "your name"}”.
            </p>
          </div>
        </div>
      ) : null}

      {joinSelected ? (
        <div className="space-y-3 rounded-2xl border border-[#C4EBF2] bg-white p-4">
          <div>
            <label htmlFor="org-search" className={fieldLabelClass}>
              Search organizations
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#557393]">
                <SearchIcon className="h-4 w-4" />
              </span>
              <input
                id="org-search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by organization name"
                className={`${textInputNoIconClass} pl-10`}
                autoComplete="off"
              />
            </div>
          </div>

          {searchError ? (
            <InfoBanner tone="warning">{searchError}</InfoBanner>
          ) : null}

          {isLoading ? (
            <div className="flex items-center gap-2 text-sm text-[#557393]">
              <Spinner />
              Searching organizations…
            </div>
          ) : null}

          {!isLoading && organizations.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#557393]">
                Organizations you can request to join
                {totalCount > 0 ? ` · ${totalCount}` : ""}
              </p>
              <div
                ref={scrollRef}
                className="max-h-64 space-y-2 overflow-y-auto pr-1"
              >
                {organizations.map((org) => (
                  <OrganizationCard
                    key={org.id}
                    organization={org}
                    selected={selectedOrg?.id === org.id}
                    onSelect={() => {
                      onSelectOrg(org);
                      onChooseIntent("join");
                    }}
                  />
                ))}
                <div ref={loadMoreRef} className="h-4 w-full" />
                {isLoadingMore ? (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs text-[#557393]">
                    <Spinner />
                    Loading more…
                  </div>
                ) : null}
                {!hasMore && organizations.length > 0 ? (
                  <p className="pb-1 text-center text-[11px] text-[#557393]">
                    End of results
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {!isLoading && !searchError && organizations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#C4EBF2] bg-[#F0FAFC] px-4 py-6 text-center">
              <BuildingIcon className="mx-auto h-7 w-7 text-[#38B2D1]" />
              <p className="mt-2 text-sm font-semibold text-[#0B1F3D]">
                {debouncedQuery
                  ? "No organizations match your search"
                  : "No organizations found for this industry"}
              </p>
              <p className="mt-1 text-xs text-[#557393]">
                You can still use an invitation, or create your own workspace.
              </p>
              <button
                type="button"
                onClick={() => onChooseIntent("independent")}
                className="mt-3 text-xs font-bold text-[#38B2D1] hover:underline"
              >
                Create your own organization →
              </button>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                setShowInviteField(true);
                onChooseIntent("invitation");
              }}
              className="text-xs font-bold text-[#38B2D1] hover:underline"
            >
              {showInviteField || intent === "invitation"
                ? "Using an invitation"
                : "I have an invitation token"}
            </button>
            {(showInviteField || intent === "invitation") && (
              <>
                <label className={fieldLabelClass} htmlFor="invitation-token">
                  Invitation token
                </label>
                <input
                  id="invitation-token"
                  value={invitationToken}
                  onChange={(e) => {
                    onInvitationTokenChange(e.target.value);
                    onChooseIntent("invitation");
                  }}
                  className={textInputNoIconClass}
                  placeholder="Paste invitation token"
                  autoComplete="off"
                />
              </>
            )}
          </div>
        </div>
      ) : null}

      <div className="flex gap-2">
        <button type="button" onClick={onBack} className={secondaryButtonClass}>
          Back
        </button>
        <button
          type="submit"
          disabled={isSubmitting || !intent}
          className={primaryButtonClass}
        >
          {isSubmitting ? (
            <Spinner />
          ) : (
            <>
              {createSelected
                ? "Create workspace"
                : intent === "invitation"
                  ? "Accept invitation"
                  : "Continue"}
              <ArrowIcon className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}

function PathButton({
  active,
  title,
  description,
  onClick,
}: {
  active: boolean;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border px-3 py-3 text-left transition ${
        active
          ? "border-[#38B2D1] bg-[#F0FAFC] shadow-sm"
          : "border-[#C4EBF2] bg-white hover:border-[#38B2D1]/60"
      }`}
    >
      <div className="text-sm font-bold text-[#0B1F3D]">{title}</div>
      <p className="mt-1 text-[11px] leading-relaxed text-[#557393]">
        {description}
      </p>
    </button>
  );
}
