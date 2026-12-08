"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  FormEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  useCreateCard,
  useCreateCustomer,
  useCustomers,
  useTemplate,
  useUpdateCard,
} from "@/hooks/cards";
import { useAuthStore } from "@/stores/auth-store";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError, apiClient } from "@/lib/api/client";
import { formatDearCustomerName } from "@/lib/campaigns/master-design";
import { formatOrganizationBrandLine } from "@/lib/cards/organization-brand-line";
import type { OrganizationBranding } from "@/lib/types/cards";
import { BackStep } from "./BackStep";
import { CardFlipPreview } from "./CardFlipPreview";
import { CustomizeHeader } from "./CustomizeHeader";
import { FrontStep } from "./FrontStep";
import {
  EMPTY_NEW_CUSTOMER,
  type CardSide,
  type NewCustomerFormState,
} from "./types";

export function NewCardForm() {
  const searchParams = useSearchParams();
  const templateId = searchParams.get("templateId");
  const router = useRouter();
  const { showToast } = useToast();
  const {
    data: template,
    isLoading: templateLoading,
    refetch: refetchTemplate,
    isFetching: fetchingTemplate,
  } = useTemplate(templateId);
  const {
    data: customers,
    isLoading: customersLoading,
    refetch: refetchCustomers,
    isFetching: fetchingCustomers,
  } = useCustomers();
  const createCustomer = useCreateCustomer();
  const createCard = useCreateCard();
  const updateCard = useUpdateCard();
  const profile = useAuthStore((s) => s.profile);
  const membership = useAuthStore((s) => s.membership);
  const activeOrganizationId = useAuthStore((s) => s.activeOrganizationId);

  const defaultSender = useMemo(() => {
    const name = [profile?.first_name, profile?.last_name]
      .filter(Boolean)
      .join(" ")
      .trim();
    return name || membership?.organization?.name || "";
  }, [profile, membership]);

  const organizationBrandLine = useMemo(
    () =>
      formatOrganizationBrandLine(
        membership?.organization?.name,
        membership?.organization?.industry?.name
      ) ?? null,
    [membership]
  );

  const [activeSide, setActiveSide] = useState<CardSide>("front");
  const [customerId, setCustomerId] = useState("");
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [occasionHeading, setOccasionHeading] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [personalMessage, setPersonalMessage] = useState("");
  const [senderName, setSenderName] = useState("");
  const [phone, setPhone] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [website, setWebsite] = useState("");
  const [includeCompanyLogo, setIncludeCompanyLogo] = useState(false);
  const [brandingLogoUrl, setBrandingLogoUrl] = useState<string | null>(null);
  const [newCustomer, setNewCustomer] =
    useState<NewCustomerFormState>(EMPTY_NEW_CUSTOMER);

  const frontStepRef = useRef<HTMLDivElement>(null);
  const backStepRef = useRef<HTMLDivElement>(null);
  const [formStepHeight, setFormStepHeight] = useState<number | null>(null);

  useEffect(() => {
    if (defaultSender && !senderName) {
      setSenderName(defaultSender);
    }
  }, [defaultSender, senderName]);

  useEffect(() => {
    let cancelled = false;
    apiClient<{ branding: OrganizationBranding }>("/api/organization/branding")
      .then((data) => {
        if (cancelled) return;
        const logo = data.branding.logo_url?.trim() || null;
        setBrandingLogoUrl(logo);
        if (logo) setIncludeCompanyLogo(true);
        else setIncludeCompanyLogo(false);
      })
      .catch(() => {
        if (!cancelled) {
          setBrandingLogoUrl(null);
          setIncludeCompanyLogo(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrganizationId]);

  useEffect(() => {
    setCustomerId("");
    setCustomerName("");
    setOccasionHeading("");
    setShowNewCustomer(false);
    setActiveSide("front");
  }, [activeOrganizationId]);

  useEffect(() => {
    if (!customerId || !customers) return;
    const selected = customers.find((customer) => customer.id === customerId);
    if (selected) {
      setCustomerName(selected.first_name.trim());
    }
  }, [customerId, customers]);

  useLayoutEffect(() => {
    const activeStep =
      activeSide === "front" ? frontStepRef.current : backStepRef.current;
    if (!activeStep) return;
    const updateHeight = () => {
      setFormStepHeight(activeStep.offsetHeight);
    };
    updateHeight();
    if (typeof ResizeObserver === "undefined") return;
    const resizeObserver = new ResizeObserver(updateHeight);
    resizeObserver.observe(activeStep);
    return () => resizeObserver.disconnect();
  }, [activeSide, showNewCustomer, template?.id, customersLoading]);

  if (!templateId) {
    return (
      <div className="rounded-3xl border border-[#C4EBF2] bg-white p-8 text-center">
        <p className="text-sm font-semibold text-[#0B1F3D]">
          Select a template first
        </p>
        <Link
          href="/dashboard/templates"
          className="mt-3 inline-block text-xs font-bold text-[#38B2D1]"
        >
          Browse templates
        </Link>
      </div>
    );
  }

  if (templateLoading || customersLoading) {
    return (
      <div className="py-16">
        <ThemeLoader label="Loading customization…" size="lg" />
      </div>
    );
  }

  if (!template) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        Template not found.
      </div>
    );
  }

  const handleCreateCustomer = async (options?: {
    startCampaign?: boolean;
  }) => {
    try {
      const result = await createCustomer.mutateAsync(newCustomer);
      setCustomerId(result.customer.id);
      setCustomerName(result.customer.first_name.trim());
      setShowNewCustomer(false);
      showToast({
        tone: "success",
        title: "Customer added",
        description: options?.startCampaign
          ? "Opening campaign setup…"
          : "You can now personalize and save the card.",
      });
      if (options?.startCampaign) {
        router.push("/dashboard/customers?start=1");
      }
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not add customer",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please check the address fields.",
      });
    }
  };

  const validateFrontStep = () => {
    if (!customerId) {
      showToast({
        tone: "error",
        title: "Recipient required",
        description: "Select or create a customer first.",
      });
      return false;
    }
    if (!customerName.trim()) {
      showToast({
        tone: "error",
        title: "Customer name required",
        description: "Enter the customer name that should appear on the card.",
      });
      return false;
    }
    if (!personalMessage.trim()) {
      showToast({
        tone: "error",
        title: "Personal message required",
        description: "Add a personal message before continuing to the back.",
      });
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!validateFrontStep()) return;
    setShowNewCustomer(false);
    setActiveSide("back");
  };

  const handleBack = () => {
    setActiveSide("front");
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!validateFrontStep()) {
      setActiveSide("front");
      return;
    }
    if (!senderName.trim()) {
      showToast({
        tone: "error",
        title: "Sender name required",
        description: "Enter the sender name that should appear on the back.",
      });
      setActiveSide("back");
      return;
    }
    if (includeCompanyLogo && !brandingLogoUrl?.trim()) {
      showToast({
        tone: "error",
        title: "Organization logo missing",
        description:
          "Ask the organization owner to upload a logo in branding settings, or turn the logo option off.",
      });
      setActiveSide("back");
      return;
    }
    try {
      const profileImage = profile?.avatar_url?.trim();
      const fieldValues = {
        occasion_heading: occasionHeading.trim() || undefined,
        customer_name: formatDearCustomerName(customerName),
        personal_message: personalMessage,
        sender_name: senderName,
        phone,
        email_address: emailAddress,
        website,
        ...(profileImage ? { profile_image: profileImage } : {}),
        ...(includeCompanyLogo && brandingLogoUrl?.trim()
          ? { company_logo: brandingLogoUrl.trim() }
          : {}),
        ...(includeCompanyLogo && organizationBrandLine
          ? { organization_line: organizationBrandLine }
          : {}),
      };
      const created = await createCard.mutateAsync({
        template_id: template.id,
        customer_id: customerId,
        field_values: fieldValues,
      });
      await updateCard.mutateAsync({
        id: created.card.id,
        field_values: fieldValues,
      });
      router.push(`/dashboard/cards/${created.card.id}`);
    } catch (error) {
      showToast({
        tone: "error",
        title: "Could not save card",
        description:
          error instanceof ApiClientError
            ? error.message
            : "Please try again.",
      });
    }
  };

  const previewMessage = personalMessage;
  const isSaving = createCard.isPending || updateCard.isPending;

  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-6xl space-y-6">
      <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="space-y-5 rounded-3xl border border-[#C4EBF2] bg-white p-5 sm:p-6">
          <CustomizeHeader
            templateName={template.name}
            activeSide={activeSide}
            onRefetch={() => {
              void refetchTemplate();
              void refetchCustomers();
            }}
            isRefreshing={
              (fetchingTemplate || fetchingCustomers) &&
              !(templateLoading || customersLoading)
            }
          />

          <div
            className="relative overflow-hidden transition-[height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
            style={{
              height:
                formStepHeight === null ? undefined : `${formStepHeight}px`,
            }}
          >
            <div
              ref={frontStepRef}
              aria-hidden={activeSide !== "front"}
              className={`space-y-5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:transform-none ${
                formStepHeight === null && activeSide === "front"
                  ? "relative"
                  : "absolute inset-x-0 top-0"
              } ${
                activeSide === "front"
                  ? "translate-x-0 scale-100 opacity-100 delay-75"
                  : "pointer-events-none -translate-x-4 scale-[0.985] opacity-0"
              }`}
            >
              <FrontStep
                disabled={activeSide !== "front"}
                customers={customers ?? []}
                customerId={customerId}
                onCustomerIdChange={setCustomerId}
                showNewCustomer={showNewCustomer}
                onToggleNewCustomer={() =>
                  setShowNewCustomer((previous) => !previous)
                }
                newCustomer={newCustomer}
                onNewCustomerChange={setNewCustomer}
                onCreateCustomer={() => void handleCreateCustomer()}
                onCreateCustomerAndStartCampaign={() =>
                  void handleCreateCustomer({ startCampaign: true })
                }
                isCreatingCustomer={createCustomer.isPending}
                occasionHeading={occasionHeading}
                onOccasionHeadingChange={setOccasionHeading}
                customerName={customerName}
                onCustomerNameChange={setCustomerName}
                personalMessage={personalMessage}
                onPersonalMessageChange={setPersonalMessage}
                onNext={handleNext}
              />
            </div>

            <div
              ref={backStepRef}
              aria-hidden={activeSide !== "back"}
              className={`space-y-5 transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none motion-reduce:transform-none ${
                formStepHeight === null && activeSide === "back"
                  ? "relative"
                  : "absolute inset-x-0 top-0"
              } ${
                activeSide === "back"
                  ? "translate-x-0 scale-100 opacity-100 delay-75"
                  : "pointer-events-none translate-x-4 scale-[0.985] opacity-0"
              }`}
            >
              <BackStep
                disabled={activeSide !== "back"}
                senderName={senderName}
                onSenderNameChange={setSenderName}
                phone={phone}
                onPhoneChange={setPhone}
                emailAddress={emailAddress}
                onEmailAddressChange={setEmailAddress}
                website={website}
                onWebsiteChange={setWebsite}
                includeCompanyLogo={includeCompanyLogo}
                onIncludeCompanyLogoChange={setIncludeCompanyLogo}
                brandingLogoUrl={brandingLogoUrl}
                onBack={handleBack}
                isSaving={isSaving}
              />
            </div>
          </div>
        </section>

        <CardFlipPreview
          template={template}
          activeSide={activeSide}
          customerName={customerName}
          occasionHeading={occasionHeading}
          previewMessage={previewMessage}
          senderName={senderName}
          phone={phone}
          emailAddress={emailAddress}
          website={website}
          organizationLogoUrl={
            includeCompanyLogo ? brandingLogoUrl : null
          }
          organizationBrandLine={
            includeCompanyLogo ? organizationBrandLine : null
          }
          profileImageUrl={profile?.avatar_url?.trim() || null}
        />
      </div>
    </form>
  );
}
