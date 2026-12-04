"use client";

import { useState } from "react";
import { ArrowIcon, BuildingIcon } from "@/components/ui/Icons";
import type {
  DiscoverableOrganizationSummary,
  DiscoveryResult,
} from "@/lib/types/onboarding";
import type { SignupIntent } from "@/stores/auth-store";
import { OrganizationCard } from "@/components/auth/signup/OrganizationCard";
import {
  FormError,
  InfoBanner,
  fieldLabelClass,
  primaryButtonClass,
  secondaryButtonClass,
  Spinner,
  textInputNoIconClass,
} from "@/components/auth/signup/shared";

type WorkspaceStepProps = {
  industryName: string | null;
  discovery: DiscoveryResult | null;
  isDiscovering: boolean;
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

export function WorkspaceStep({
  industryName,
  discovery,
  isDiscovering,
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

  const createSelected = intent === "independent";
  const joinSelected = intent === "join" || intent === "invitation";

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
          description="Start your own workspace as an independent professional or business."
          onClick={() => onChooseIntent("independent")}
        />
        <PathButton
          active={joinSelected}
          title="Join an existing organization"
          description="Find your organization and connect with your team."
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
            You become the Owner of this workspace. Use your personal or
            professional name — a registered business name is not required.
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
          {isDiscovering ? (
            <div className="flex items-center gap-2 text-sm text-[#557393]">
              <Spinner />
              Looking up organizations…
            </div>
          ) : null}

          {discovery && discovery.state !== "ready" ? (
            <InfoBanner tone="warning">{discovery.message}</InfoBanner>
          ) : null}

          {discovery?.state === "ready" && discovery.organizations.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#557393]">
                Organizations you can request to join
              </p>
              <div className="space-y-2">
                {discovery.organizations.map((org) => (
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
              </div>
            </div>
          ) : null}

          {discovery?.state === "ready" &&
          discovery.organizations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#C4EBF2] bg-[#F0FAFC] px-4 py-6 text-center">
              <BuildingIcon className="mx-auto h-7 w-7 text-[#38B2D1]" />
              <p className="mt-2 text-sm font-semibold text-[#0B1F3D]">
                No organizations found for this industry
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
