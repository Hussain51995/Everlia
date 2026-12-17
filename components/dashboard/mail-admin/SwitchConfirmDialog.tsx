"use client";

import { useEffect, useId } from "react";

type Props = {
  open: boolean;
  currentName: string;
  requestedName: string;
  ready: boolean;
  blockers: string[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function SwitchConfirmDialog({
  open,
  currentName,
  requestedName,
  ready,
  blockers,
  pending,
  onCancel,
  onConfirm,
}: Props) {
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        aria-label="Close dialog"
        className="absolute inset-0 bg-[#0B1F3D]/70"
        onClick={onCancel}
      />
      <div className="relative z-10 w-full max-w-lg rounded-t-3xl border border-[#C4EBF2] bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        <h2 id={titleId} className="text-lg font-extrabold text-[#0B1F3D]">
          Switch physical mail provider
        </h2>
        <dl className="mt-4 space-y-2 text-sm text-[#0B1F3D]">
          <div className="flex justify-between gap-4">
            <dt className="text-[#557393]">Current provider</dt>
            <dd className="font-semibold">{currentName}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#557393]">Requested provider</dt>
            <dd className="font-semibold">{requestedName}</dd>
          </div>
        </dl>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-[#557393]">
          <li>New unassigned mailings reserve the requested provider.</li>
          <li>Existing assigned transactions stay with their original provider.</li>
          <li>Campaigns and card designs stay unchanged.</li>
        </ul>
        {blockers.length > 0 ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Missing readiness requirements</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {blockers.slice(0, 8).map((item) => (
                <li key={item}>{item}</li>
              ))}
              {blockers.length > 8 ? <li>{blockers.length - 8} more requirements</li> : null}
            </ul>
          </div>
        ) : null}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[42px] items-center rounded-2xl border border-[#C4EBF2] px-4 text-sm font-bold text-[#0B1F3D]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!ready || pending}
            className="inline-flex min-h-[42px] items-center rounded-2xl bg-[#38B2D1] px-4 text-sm font-bold text-white disabled:opacity-50"
          >
            {pending ? "Switching…" : "Confirm Switch"}
          </button>
        </div>
      </div>
    </div>
  );
}
