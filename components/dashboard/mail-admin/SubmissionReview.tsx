"use client";

import { useState } from "react";
import { ApiClientError } from "@/lib/api/client";
import { ThemeLoader } from "@/components/ui/ThemeLoader";
import {
  useMailSubmissionReview,
  useReconcileMailSubmission,
  type MailSubmissionReviewRow,
} from "@/hooks/admin/use-mail-provider";

export function SubmissionReview() {
  const [state, setState] = useState("review");
  const [provider, setProvider] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<MailSubmissionReviewRow | null>(null);
  const [orderId, setOrderId] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const search = /^[A-Za-z0-9_-]{1,80}$/.test(q) ? q : "";
  const review = useMailSubmissionReview({ state, provider, q: search, page });
  const reconcile = useReconcileMailSubmission();

  const total = review.data?.total ?? 0;
  const pageSize = review.data?.pageSize ?? 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  const run = (
    id: string,
    body: { action: "refresh_status" } | { action: "attach_order"; providerMailId: string }
  ) => {
    setActionError(null);
    reconcile.mutate(
      { id, body },
      {
        onSuccess: () => {
          setSelected(null);
          setOrderId("");
        },
        onError: (error) => {
          setActionError(
            error instanceof ApiClientError ? error.message : "Reconciliation failed"
          );
        },
      }
    );
  };

  return (
    <section className="space-y-4 rounded-3xl border border-[#C4EBF2] bg-white p-5 shadow-sm">
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3D]">
          Mail submission review
        </h2>
        <p className="mt-1 text-sm text-[#557393]">
          Reserved and uncertain submissions stay with their original provider.
          Rows without an order id are not released or resent.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold text-[#0B1F3D]">
          State
          <select
            value={state}
            onChange={(event) => {
              setState(event.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-2xl border border-[#C4EBF2] px-3 py-2 text-sm"
          >
            <option value="review">Needs review</option>
            <option value="reserved">Reserved</option>
            <option value="uncertain">Uncertain</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-[#0B1F3D]">
          Provider
          <select
            value={provider}
            onChange={(event) => {
              setProvider(event.target.value);
              setPage(1);
            }}
            className="mt-1 w-full rounded-2xl border border-[#C4EBF2] px-3 py-2 text-sm"
          >
            <option value="">All</option>
            <option value="postgrid">PostGrid</option>
            <option value="thanksio">Thanks.io</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-[#0B1F3D]">
          Search
          <input
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              setPage(1);
            }}
            placeholder="Transaction, card, or order id"
            className="mt-1 w-full rounded-2xl border border-[#C4EBF2] px-3 py-2 text-sm"
          />
        </label>
      </div>

      {review.isLoading ? <ThemeLoader label="Loading submissions…" className="py-6" /> : null}
      {review.isError ? (
        <p className="text-sm font-medium text-rose-700">
          {review.error instanceof ApiClientError
            ? review.error.message
            : "Failed to load submissions"}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-[#557393]">
            <tr>
              <th className="px-2 py-2">Transaction</th>
              <th className="px-2 py-2">Card</th>
              <th className="px-2 py-2">Provider</th>
              <th className="px-2 py-2">State</th>
              <th className="px-2 py-2">Updated</th>
            </tr>
          </thead>
          <tbody>
            {(review.data?.submissions ?? []).map((row) => (
              <tr
                key={row.id}
                className="cursor-pointer border-t border-[#C4EBF2]"
                onClick={() => {
                  setSelected(row);
                  setOrderId("");
                  setActionError(null);
                }}
              >
                <td className="px-2 py-2 font-mono text-xs">{row.id.slice(0, 8)}</td>
                <td className="px-2 py-2 font-mono text-xs">{row.greetingCardId.slice(0, 8)}</td>
                <td className="px-2 py-2">{row.providerName ?? "Unknown"}</td>
                <td className="px-2 py-2">{row.state}</td>
                <td className="px-2 py-2">{new Date(row.updatedAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {review.data && review.data.submissions.length === 0 ? (
          <p className="px-2 py-4 text-sm text-[#557393]">No submissions need review.</p>
        ) : null}
      </div>

      <div className="flex items-center justify-between text-sm text-[#557393]">
        <span>
          Page {page} of {pages}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            className="rounded-2xl border border-[#C4EBF2] px-3 py-1 font-semibold disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage((value) => value + 1)}
            className="rounded-2xl border border-[#C4EBF2] px-3 py-1 font-semibold disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      {selected ? (
        <div className="rounded-2xl border border-[#C4EBF2] bg-[#F0FAFC] p-4 text-sm text-[#0B1F3D]">
          <h3 className="font-bold">Transaction details</h3>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            <Detail label="Transaction" value={selected.id} />
            <Detail label="Greeting card" value={selected.greetingCardId} />
            <Detail label="Provider" value={selected.providerName ?? "Unknown"} />
            <Detail label="Order id" value={selected.providerMailId ?? "None"} />
            <Detail label="State" value={selected.state ?? "Unknown"} />
            <Detail label="Created" value={new Date(selected.createdAt).toLocaleString()} />
            <Detail label="Campaign" value={selected.campaignId ?? "None"} />
            <Detail label="Campaign mailing" value={selected.campaignMailingId ?? "None"} />
          </dl>
          <p className="mt-3 text-[#557393]">{selected.failureReason}</p>
          {selected.manualInvestigationRequired ? (
            <p className="mt-2 font-semibold text-amber-800">
              Manual provider investigation is required. This reservation is not released automatically.
            </p>
          ) : (
            <button
              type="button"
              disabled={reconcile.isPending}
              onClick={() => run(selected.id, { action: "refresh_status" })}
              className="mt-3 rounded-2xl bg-[#38B2D1] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              Refresh status from original provider
            </button>
          )}
          <label className="mt-4 block font-semibold">
            Verify a provider order id
            <input
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              className="mt-1 w-full rounded-2xl border border-[#C4EBF2] bg-white px-3 py-2"
              placeholder="Order id from the original provider"
            />
          </label>
          <button
            type="button"
            disabled={reconcile.isPending || orderId.trim().length === 0}
            onClick={() =>
              run(selected.id, { action: "attach_order", providerMailId: orderId.trim() })
            }
            className="mt-2 rounded-2xl border border-[#C4EBF2] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            Verify and attach
          </button>
          <p className="mt-2 text-xs text-[#557393]">
            Attachment succeeds only when the original provider returns this order and the order references this greeting card.
          </p>
          {actionError ? <p className="mt-2 font-medium text-rose-700">{actionError}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-[#557393]">{label}</dt>
      <dd className="break-all font-medium">{value}</dd>
    </div>
  );
}
