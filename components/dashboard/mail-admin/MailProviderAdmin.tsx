"use client";

import { useState } from "react";
import { ApiClientError } from "@/lib/api/client";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import { useToast } from "@/components/ui/Toast";
import {
  useMailProviderAdmin,
  useSwitchMailProvider,
  useThanksIoConnectionCheck,
} from "@/hooks/admin";
import type { MailProviderAdminCard } from "@/lib/mail/provider-admin";
import { SubmissionReview } from "@/components/dashboard/mail-admin/SubmissionReview";
import { SwitchConfirmDialog } from "@/components/dashboard/mail-admin/SwitchConfirmDialog";

export function MailProviderAdmin() {
  const { showToast } = useToast();
  const query = useMailProviderAdmin();
  const switchProvider = useSwitchMailProvider();
  const connectionCheck = useThanksIoConnectionCheck();
  const [selected, setSelected] = useState<"postgrid" | "thanksio" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (query.isLoading) {
    return (
      <div className="rounded-3xl border border-[#C4EBF2] bg-white p-8">
        <ThemeLoader label="Loading physical mail providers…" className="py-8" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm font-medium text-rose-700">
        {query.error instanceof ApiClientError
          ? query.error.message
          : "Failed to load physical mail providers"}
      </div>
    );
  }

  const data = query.data;
  const chosen =
    data.providers.find((provider) => provider.slug === selected) ?? null;
  const active = data.providers.find((provider) => provider.active) ?? null;

  const askSwitch = () => {
    setFormError(null);
    if (!chosen || chosen.active) return;
    setConfirmOpen(true);
  };

  const confirmSwitch = () => {
    if (!chosen || chosen.blockers.length > 0) return;
    switchProvider.mutate(chosen.slug, {
      onSuccess: (result) => {
        setConfirmOpen(false);
        setSelected(null);
        showToast({
          tone: "success",
          title: result.idempotent ? "Provider unchanged" : "Provider switched",
          description: `${result.resultingProvider} is the active provider. Regenerate existing card artwork if the provider changed.`,
        });
      },
      onError: (error) => {
        setFormError(
          error instanceof ApiClientError ? error.message : "The switch failed"
        );
      },
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#0B1F3D]">Physical Mail</h1>
        <p className="mt-1 text-sm text-[#557393]">
          Select one active postcard provider. Artwork generation and Send Card
          follow that provider across the app. Test vs live is set in env
          (POSTGRID_MODE / THANKS_IO_MODE). Credentials stay on the server.
        </p>
      </div>

      <section className="rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3D]">
          Active provider
        </h2>
        {data.active ? (
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <Item label="Provider" value={data.active.name} />
            <Item
              label="Configuration"
              value={
                data.schema.atomicSwitchAvailable
                  ? "Atomic switch installed"
                  : "Atomic switch not installed"
              }
            />
            <Item label="Execution mode" value={data.active.executionModeLabel} />
            <Item
              label="Operational"
              value={
                active?.operational
                  ? "Available for new mailings"
                  : "Active, with missing requirements"
              }
            />
          </dl>
        ) : (
          <p className="mt-3 text-sm text-rose-700">No active provider is configured.</p>
        )}
        <p className="mt-3 text-sm text-[#557393]">
          {data.lastSwitch
            ? `Last switch ${new Date(data.lastSwitch.at).toLocaleString()}: ${data.lastSwitch.previousProvider ?? "none"} to ${data.lastSwitch.resultingProvider ?? "unknown"} (${data.lastSwitch.result}).`
            : "No switch has been recorded."}
        </p>
        {data.note ? (
          <p className="mt-3 text-sm text-[#557393]">{data.note}</p>
        ) : null}
        {!data.schema.thanksIoRegistered ? (
          <p className="mt-3 text-sm font-medium text-amber-800">
            Thanks.io is not registered in this database. Apply migration 054
            before relying on database-level duplicate prevention.
          </p>
        ) : null}
        {!data.schema.atomicSwitchAvailable ? (
          <p className="mt-2 text-sm font-medium text-amber-800">
            Apply migration 055 before switching providers.
          </p>
        ) : null}
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3D]">
          Provider selection
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {data.providers.map((provider) => (
            <ProviderCard
              key={provider.slug}
              provider={provider}
              selected={selected === provider.slug}
              onSelect={() => setSelected(provider.slug)}
            />
          ))}
        </div>
        {formError ? (
          <p className="text-sm font-medium text-rose-700">{formError}</p>
        ) : null}
        <button
          type="button"
          onClick={askSwitch}
          disabled={!chosen || chosen.active || switchProvider.isPending}
          className="inline-flex min-h-[42px] items-center rounded-2xl bg-[#38B2D1] px-5 text-sm font-bold text-white disabled:opacity-50"
        >
          Review switch
        </button>
        <p className="text-sm text-[#557393]">{data.connectionTest.reason}</p>
        <button
          type="button"
          onClick={() => connectionCheck.mutate()}
          disabled={connectionCheck.isPending}
          className="inline-flex min-h-[42px] items-center rounded-2xl border border-[#C4EBF2] px-5 text-sm font-bold text-[#0B1F3D] disabled:opacity-50"
        >
          Check Thanks.io credentials
        </button>
        {connectionCheck.isError ? (
          <p className="text-sm font-medium text-amber-800">
            {connectionCheck.error instanceof ApiClientError
              ? connectionCheck.error.message
              : "Thanks.io credential check failed"}
          </p>
        ) : null}
        {connectionCheck.data ? (
          <p className="text-sm text-[#0B1F3D]">
            Credentials accepted. Account Test Mode:{" "}
            {String(connectionCheck.data.accountTestMode)}.
            {connectionCheck.data.estimate?.totalCostInCents != null
              ? ` Sample estimate: ${(connectionCheck.data.estimate.totalCostInCents / 100).toFixed(2)} USD.`
              : ""}{" "}
            Account Test Mode is managed on Thanks.io, not by Everlia THANKS_IO_MODE.
          </p>
        ) : null}
      </section>

      <SubmissionReview />

      <SwitchConfirmDialog
        open={confirmOpen}
        currentName={data.active?.name ?? "None"}
        requestedName={chosen?.name ?? ""}
        ready={Boolean(chosen && chosen.blockers.length === 0)}
        blockers={chosen?.blockers ?? []}
        pending={switchProvider.isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={confirmSwitch}
      />
    </div>
  );
}

function ProviderCard({
  provider,
  selected,
  onSelect,
}: {
  provider: MailProviderAdminCard;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={`block cursor-pointer rounded-3xl border bg-white p-5 shadow-sm ${
        selected ? "border-[#38B2D1]" : "border-[#C4EBF2]"
      }`}
    >
      <span className="flex items-start justify-between gap-3">
        <span>
          <input
            type="radio"
            name="mail-provider"
            className="mr-2"
            checked={selected}
            onChange={onSelect}
          />
          <span className="text-lg font-extrabold text-[#0B1F3D]">
            {provider.name}
          </span>
        </span>
        <span className="rounded-full bg-[#F0FAFC] px-2.5 py-0.5 text-xs font-bold text-[#0B1F3D]">
          {provider.active ? "Active" : "Inactive"}
        </span>
      </span>
      <dl className="mt-3 space-y-1 text-sm text-[#557393]">
        <div>Format: {provider.format}</div>
        <div>Artwork: {provider.artwork}</div>
        <div>Env mode: {provider.executionMode}</div>
        <div>
          Operational:{" "}
          {provider.operational ? "Ready for new mailings" : "Blocked"}
        </div>
      </dl>
      {provider.blockers.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm text-rose-700">
          {provider.blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
      ) : null}
      <ul className="mt-3 space-y-1">
        {provider.readiness.map((item) => (
          <li key={item.key} className="text-sm text-[#0B1F3D]">
            <span className="font-semibold">{item.label}:</span>{" "}
            <span className="capitalize">{item.state}</span>
            <span className="block text-xs text-[#557393]">{item.detail}</span>
          </li>
        ))}
      </ul>
    </label>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-[#557393]">{label}</dt>
      <dd className="font-semibold text-[#0B1F3D]">{value}</dd>
    </div>
  );
}
