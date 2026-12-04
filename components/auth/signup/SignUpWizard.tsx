"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import {
  useAcceptInvitation,
  useDiscoverOrganizations,
  useIndustries,
  useJoinOrganization,
  useProvisionIndependent,
  useRegisterIndependent,
  useResendVerification,
  useResolveInvitation,
  useSignUp,
} from "@/hooks/auth";
import { apiClient, ApiClientError } from "@/lib/api/client";
import type { SessionPayload } from "@/lib/types/auth";
import {
  emailSchema,
  passwordSchema,
  signUpSchema,
} from "@/lib/validations/auth";
import { firstZodError } from "@/lib/validations/errors";
import { useToast } from "@/components/ui/Toast";
import { useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/hooks/auth/keys";
import { SignupProgress } from "@/components/auth/signup/SignupProgress";
import { IndustryStep } from "@/components/auth/signup/IndustryStep";
import {
  AccountSetupStep,
  type AccountSetupValues,
} from "@/components/auth/signup/AccountSetupStep";
import { WorkspaceStep } from "@/components/auth/signup/WorkspaceStep";
import { EmailVerificationPending } from "@/components/auth/signup/EmailVerificationPending";
import { clearPrivateClientState } from "@/lib/auth/clear-private-client-state";

export function SignUpWizard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const industriesQuery = useIndustries();
  const setSession = useAuthStore((s) => s.setSession);
  const membership = useAuthStore((s) => s.membership);
  const sessionReady = useAuthStore((s) => s.sessionReady);

  const {
    signupStep,
    industryId,
    organizationId,
    signupEmail,
    discoveryResult,
    signupIntent,
    invitationToken,
    accountMode,
    selectedDiscoverableOrg,
    setSignupStep,
    setIndustryId,
    setSignupEmail,
    setDiscoveryResult,
    setSignupIntent,
    setInvitationToken,
    setAccountMode,
    setSelectedDiscoverableOrg,
    setOrganizationId,
    resetSignupWizard,
  } = useAuthStore();

  const discover = useDiscoverOrganizations();
  const signUp = useSignUp();
  const joinOrganization = useJoinOrganization();
  const registerIndependent = useRegisterIndependent();
  const acceptInvitation = useAcceptInvitation();
  const resolveInvitation = useResolveInvitation();
  const provisionIndependent = useProvisionIndependent();
  const resendVerification = useResendVerification();

  const [formError, setFormError] = useState<string | null>(null);
  const [existingAccountHint, setExistingAccountHint] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [emailVerificationEnabled, setEmailVerificationEnabled] = useState(true);
  const [verificationLink, setVerificationLink] = useState<string | null>(null);
  const [accountValues, setAccountValues] = useState<AccountSetupValues>({
    firstName: "",
    lastName: "",
    phone: "",
    password: "",
    organizationName: "",
    termsAccepted: true,
  });
  const [workEmail, setWorkEmail] = useState("");

  const isSubmitting =
    signUp.isPending ||
    joinOrganization.isPending ||
    registerIndependent.isPending ||
    acceptInvitation.isPending ||
    resolveInvitation.isPending ||
    provisionIndependent.isPending;

  const selectedIndustry = industriesQuery.data?.find((i) => i.id === industryId);

  const suggestedWorkspaceName = useMemo(() => {
    const name = [accountValues.firstName, accountValues.lastName]
      .map((part) => part.trim())
      .filter(Boolean)
      .join(" ");
    return name || "My workspace";
  }, [accountValues.firstName, accountValues.lastName]);

  useEffect(() => {
    if (!sessionReady) return;
    if (membership) {
      router.replace("/dashboard");
    }
  }, [membership, router, sessionReady]);

  const showVerificationPending = (payload: {
    emailVerificationEnabled: boolean;
    verificationLink: string | null;
  }) => {
    setEmailVerificationEnabled(payload.emailVerificationEnabled);
    setVerificationLink(payload.verificationLink);
    setAwaitingConfirmation(true);
  };

  const finishAuthenticated = (message: string, description?: string) => {
    showToast({
      tone: "success",
      title: message,
      description,
    });
    resetSignupWizard();
    router.push("/dashboard");
    router.refresh();
  };

  const handleSignupCreated = (payload: {
    requiresEmailConfirmation: boolean;
    emailVerificationEnabled: boolean;
    verificationLink: string | null;
    session?: SessionPayload | null;
  }) => {
    if (payload.requiresEmailConfirmation) {
      showVerificationPending(payload);
      return;
    }

    if (payload.session) {
      setSession(payload.session);
      queryClient.setQueryData(authKeys.session(), payload.session);
      finishAuthenticated("Welcome to Everlia", "Your workspace is ready.");
      return;
    }

    showToast({
      tone: "success",
      title: "Account created",
      description: "You can sign in with your email and password.",
    });
    resetSignupWizard();
    router.push("/sign-in");
  };

  const signInExisting = async () => {
    await clearPrivateClientState(queryClient);
    const data = await apiClient<{ session: SessionPayload }>(
      "/api/auth/sign-in",
      {
        method: "POST",
        body: { email: signupEmail, password: accountValues.password },
      }
    );
    setSession(data.session);
    queryClient.setQueryData(authKeys.session(), data.session);
    return data.session;
  };

  const handleIndustryContinue = () => {
    setFormError(null);
    if (!industryId) {
      setFormError("Select a business type to continue");
      return;
    }
    setSignupStep(2);
  };

  const handleAccountContinue = () => {
    setFormError(null);
    setExistingAccountHint(false);

    if (!industryId) {
      setFormError("Select an industry first");
      setSignupStep(1);
      return;
    }

    const parsedEmail = emailSchema.safeParse(signupEmail);
    if (!parsedEmail.success) {
      setFormError(firstZodError(parsedEmail.error, "Enter a valid email address"));
      return;
    }
    setSignupEmail(parsedEmail.data);

    if (accountMode === "new") {
      if (!accountValues.termsAccepted) {
        setFormError("Please accept the terms to continue");
        return;
      }
      if (!accountValues.firstName.trim() || !accountValues.lastName.trim()) {
        setFormError("First and last name are required");
        return;
      }
      const passwordParsed = passwordSchema.safeParse(accountValues.password);
      if (!passwordParsed.success) {
        setFormError(firstZodError(passwordParsed.error, "Invalid password"));
        return;
      }
    } else if (!accountValues.password) {
      setFormError("Enter your password");
      return;
    }

    setSignupIntent(null);
    setInvitationToken("");
    setSelectedDiscoverableOrg(null);
    setDiscoveryResult(null);
    setSignupStep(3);
  };

  const ensureDiscovery = () => {
    if (!industryId) return;
    if (discoveryResult?.state === "ready" || discover.isPending) return;
    discover.mutate(
      { industryId, email: signupEmail },
      {
        onSuccess: (result) => {
          setDiscoveryResult(result);
        },
        onError: (error) => {
          if (
            error instanceof ApiClientError &&
            error.code === "USER_EXISTS"
          ) {
            setDiscoveryResult({
              state: "ready",
              email: signupEmail,
              domain: signupEmail.includes("@")
                ? signupEmail.split("@")[1] ?? "existing"
                : "existing",
              organizations: [],
              paths: {
                canContinueIndependent: true,
                canRequestOrganization: true,
                canUseInvitation: true,
                canJoinListedOrganization: false,
              },
              message:
                "This email already has an account. Use an invitation token here, or continue with Join to sign in and search organizations.",
            });
            return;
          }
          setFormError(
            error instanceof ApiClientError
              ? error.message
              : "Unable to look up organizations"
          );
        },
      }
    );
  };

  const handleChooseIntent = (intent: "join" | "independent" | "invitation") => {
    setSignupIntent(intent);
    setFormError(null);
    if (intent === "join" || intent === "invitation") {
      ensureDiscovery();
    }
  };

  const handleWorkspaceSubmit = async () => {
    setFormError(null);
    if (!industryId || !signupIntent) {
      setFormError("Choose how you want to set up your workspace");
      return;
    }

    try {
      if (signupIntent === "independent") {
        const displayName =
          accountValues.organizationName.trim() || suggestedWorkspaceName;

        if (accountMode === "new") {
          registerIndependent.mutate(
            {
              industryId,
              email: signupEmail,
              password: accountValues.password,
              firstName: accountValues.firstName,
              lastName: accountValues.lastName,
              phone: accountValues.phone || undefined,
              workEmail: workEmail || undefined,
              displayName,
            },
            {
              onSuccess: (data) => handleSignupCreated(data),
              onError: (error) => {
                if (
                  error instanceof ApiClientError &&
                  error.code === "USER_EXISTS"
                ) {
                  setAccountMode("existing");
                  setExistingAccountHint(true);
                  setSignupStep(2);
                  setFormError(
                    "An account with this email already exists. Enter your password to continue."
                  );
                  return;
                }
                if (
                  error instanceof ApiClientError &&
                  error.code === "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION"
                ) {
                  setFormError(
                    "You already belong to an organization. Sign in to open your dashboard."
                  );
                  return;
                }
                setFormError(
                  error instanceof ApiClientError
                    ? error.message
                    : "Unable to create workspace"
                );
              },
            }
          );
          return;
        }

        const session = await signInExisting();
        if (session.membership || session.pendingMembership) {
          setFormError(
            session.membership
              ? "You already belong to an organization. Open your dashboard instead of creating another."
              : "You already have a pending join request. Open Pending request to manage it."
          );
          router.push(
            session.pendingMembership
              ? "/dashboard/pending-membership"
              : "/dashboard"
          );
          return;
        }
        const result = await provisionIndependent.mutateAsync({
          industryId,
          displayName,
          workEmail: workEmail || undefined,
        });
        finishAuthenticated("Workspace ready", result.organizationName);
        return;
      }

      if (signupIntent === "invitation") {
        if (!invitationToken.trim()) {
          setFormError("Enter your invitation token");
          return;
        }

        if (accountMode === "existing") {
          await signInExisting();
          try {
            const result = await acceptInvitation.mutateAsync({
              invitationToken: invitationToken.trim(),
              workEmail: workEmail || undefined,
            });
            finishAuthenticated("Invitation accepted", result.organizationName);
          } catch (error) {
            if (
              error instanceof ApiClientError &&
              error.code === "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION"
            ) {
              setFormError(
                "You already belong to an organization, so this invitation cannot be used."
              );
              return;
            }
            throw error;
          }
          return;
        }

        resolveInvitation.mutate(
          { invitationToken: invitationToken.trim() },
          {
            onSuccess: (resolved) => {
              setOrganizationId(resolved.organizationId);
              const parsed = signUpSchema.safeParse({
                email: signupEmail,
                password: accountValues.password,
                firstName: accountValues.firstName,
                lastName: accountValues.lastName,
                phone: accountValues.phone,
                workEmail,
                organizationId: resolved.organizationId,
              });
              if (!parsed.success) {
                setFormError(
                  firstZodError(parsed.error, "Invalid account details")
                );
                return;
              }
              signUp.mutate(parsed.data, {
                onSuccess: (data) => handleSignupCreated(data),
                onError: (error) => {
                  setFormError(
                    error instanceof ApiClientError
                      ? error.message
                      : "Unable to create account"
                  );
                },
              });
            },
            onError: (error) => {
              setFormError(
                error instanceof ApiClientError
                  ? error.message
                  : "Invitation is invalid or expired"
              );
            },
          }
        );
        return;
      }

      // join
      if (accountMode === "existing" && !organizationId) {
        await signInExisting();
        resetSignupWizard();
        router.push("/dashboard/join-organization");
        router.refresh();
        return;
      }

      if (!organizationId || !selectedDiscoverableOrg) {
        setFormError("Select an organization to join, or use an invitation");
        return;
      }

      if (accountMode === "new") {
        const parsed = signUpSchema.safeParse({
          email: signupEmail,
          password: accountValues.password,
          firstName: accountValues.firstName,
          lastName: accountValues.lastName,
          phone: accountValues.phone,
          workEmail,
          organizationId,
        });
        if (!parsed.success) {
          setFormError(firstZodError(parsed.error, "Invalid account details"));
          return;
        }
        signUp.mutate(parsed.data, {
          onSuccess: (data) => handleSignupCreated(data),
          onError: (error) => {
            if (
              error instanceof ApiClientError &&
              error.code === "USER_EXISTS"
            ) {
              setAccountMode("existing");
              setExistingAccountHint(true);
              setSignupStep(2);
              setFormError(
                "An account with this email already exists. Enter your password to continue."
              );
              return;
            }
            setFormError(
              error instanceof ApiClientError
                ? error.message
                : "Unable to create account"
            );
          },
        });
        return;
      }

      const data = await joinOrganization.mutateAsync({
        email: signupEmail,
        password: accountValues.password,
        organizationId,
        workEmail: workEmail || undefined,
      });
      finishAuthenticated(
        data.pending
          ? "Request sent"
          : data.alreadyMember
            ? "Already a member"
            : "Joined organization",
        data.pending
          ? "An administrator must approve your request before you can access the workspace."
          : data.organizationName
      );
    } catch (error) {
      if (
        error instanceof ApiClientError &&
        error.code === "USER_ALREADY_HAS_ORGANIZATION_ASSOCIATION"
      ) {
        setFormError(
          "You already belong to an organization. Sign in to open your dashboard."
        );
        return;
      }
      setFormError(
        error instanceof ApiClientError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Unable to continue"
      );
    }
  };

  if (awaitingConfirmation) {
    return (
      <EmailVerificationPending
        email={signupEmail}
        emailVerificationEnabled={emailVerificationEnabled}
        verificationLink={verificationLink}
        isResending={resendVerification.isPending}
        onResend={() => {
          resendVerification.mutate(
            { email: signupEmail },
            {
              onSuccess: (data) => {
                if (data.verificationLink) {
                  setVerificationLink(data.verificationLink);
                }
                showToast({
                  tone: "success",
                  title: "Verification email sent",
                  description: signupEmail,
                });
              },
              onError: (error) => {
                setFormError(
                  error instanceof ApiClientError
                    ? error.message
                    : "Unable to resend verification"
                );
              },
            }
          );
        }}
      />
    );
  }

  return (
    <div>
      <SignupProgress current={signupStep} />

      {selectedIndustry && signupStep > 1 ? (
        <p className="mb-4 text-[11px] font-semibold uppercase tracking-wide text-[#557393]">
          {selectedIndustry.name}
          {signupEmail && signupStep > 2 ? ` · ${signupEmail}` : ""}
        </p>
      ) : null}

      {signupStep === 1 ? (
        <IndustryStep
          industryId={industryId}
          error={formError}
          onSelect={(id) => {
            setFormError(null);
            setIndustryId(id);
          }}
          onContinue={handleIndustryContinue}
        />
      ) : null}

      {signupStep === 2 ? (
        <AccountSetupStep
          email={signupEmail}
          mode={accountMode}
          values={accountValues}
          error={formError}
          existingAccountHint={existingAccountHint}
          isSubmitting={false}
          onEmailChange={(value) => {
            setSignupEmail(value);
            setFormError(null);
            setExistingAccountHint(false);
          }}
          onChange={(patch) =>
            setAccountValues((prev) => ({ ...prev, ...patch }))
          }
          onModeChange={(mode) => {
            setAccountMode(mode);
            setFormError(null);
            setExistingAccountHint(false);
            setAccountValues((prev) => ({ ...prev, password: "" }));
          }}
          onContinue={handleAccountContinue}
          onBack={() => {
            setFormError(null);
            setSignupStep(1);
          }}
        />
      ) : null}

      {signupStep === 3 ? (
        <WorkspaceStep
          industryName={selectedIndustry?.name ?? null}
          discovery={discoveryResult}
          isDiscovering={discover.isPending}
          selectedOrg={selectedDiscoverableOrg}
          invitationToken={invitationToken}
          intent={signupIntent}
          workspaceName={accountValues.organizationName}
          suggestedWorkspaceName={suggestedWorkspaceName}
          workEmail={workEmail}
          error={formError}
          isSubmitting={isSubmitting}
          onWorkspaceNameChange={(name) =>
            setAccountValues((prev) => ({ ...prev, organizationName: name }))
          }
          onWorkEmailChange={setWorkEmail}
          onSelectOrg={(org) => {
            setFormError(null);
            setSelectedDiscoverableOrg(org);
            setSignupIntent("join");
          }}
          onInvitationTokenChange={(token) => {
            setInvitationToken(token);
            setFormError(null);
          }}
          onChooseIntent={handleChooseIntent}
          onSubmit={() => {
            void handleWorkspaceSubmit();
          }}
          onBack={() => {
            setFormError(null);
            setSignupStep(2);
          }}
        />
      ) : null}

      <p className="mt-6 text-center text-xs text-[#557393]">
        Already have an account?{" "}
        <Link
          href="/sign-in"
          className="font-bold text-[#38B2D1] hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
