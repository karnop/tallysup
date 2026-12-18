"use client";

import { useState } from "react";
import { formatINR, TallyLedger, TxRow } from "@/lib/accounting";
import { LedgerCombobox } from "./LedgerCombobox";

type QuickFilter = "all" | "suspense" | "mismatches";

interface TransactionTableProps {
  rows: TxRow[];
  invalidCount: number;
  ledgers?: TallyLedger[];
  onUpdateRow: (id: number, patch: Partial<TxRow>, recompute?: boolean) => void;
  onToggleAll: (checked: boolean) => void;
  onBulkApply: (
    keyword: string,
    counterLedger: string,
    voucherType: "" | "Payment" | "Receipt" | "Contra",
    saveAsRule: boolean
  ) => Promise<void>;
}

export function TransactionTable({
  rows,
  invalidCount,
  ledgers = [],
  onUpdateRow,
  onToggleAll,
  onBulkApply,
}: TransactionTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [bulkLedger, setBulkLedger] = useState("");
  const [bulkVoucherType, setBulkVoucherType] = useState<
    "" | "Payment" | "Receipt" | "Contra"
  >("");
  const [saveAsRule, setSaveAsRule] = useState(true);
  const [bulkApplying, setBulkApplying] = useState(false);

  const normalizedQuery = searchQuery.trim().toUpperCase();
  const suspenseCount = rows.filter(
    (r) => r.included && r.counter_ledger.trim().toLowerCase() === "suspense a/c"
  ).length;

  const visibleRows = rows.filter((r) => {
    if (quickFilter === "suspense") {
      if (!r.included || r.counter_ledger.trim().toLowerCase() !== "suspense a/c") {
        return false;
      }
    } else if (quickFilter === "mismatches") {
      if (!r.included || r.is_valid) return false;
    }

    if (!normalizedQuery) return true;
    return (
      r.narration.toUpperCase().includes(normalizedQuery) ||
      r.counter_ledger.toUpperCase().includes(normalizedQuery)
    );
  });

  const allIncluded = rows.length > 0 && rows.every((r) => r.included);

  async function handleBulkSubmit() {
    if (!searchQuery.trim() || !bulkLedger.trim()) return;
    setBulkApplying(true);
    try {
      await onBulkApply(searchQuery.trim(), bulkLedger.trim(), bulkVoucherType, saveAsRule);
      setBulkLedger("");
      setBulkVoucherType("");
    } finally {
      setBulkApplying(false);
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface-card shadow-2xs">
      {/* Sticky Toolbar: Quick Filters + Search + Bulk Assign */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface-muted/60 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border-subtle bg-surface-card p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setQuickFilter("all")}
              className={`rounded-md px-2.5 py-1 transition ${
                quickFilter === "all"
                  ? "bg-brand text-brand-fg"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              All ({rows.length})
            </button>
            <button
              type="button"
              onClick={() => setQuickFilter("suspense")}
              className={`rounded-md px-2.5 py-1 transition ${
                quickFilter === "suspense"
                  ? "bg-brand text-brand-fg"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              Suspense ({suspenseCount})
            </button>
            {invalidCount > 0 && (
              <button
                type="button"
                onClick={() => setQuickFilter("mismatches")}
                className={`rounded-md px-2.5 py-1 transition ${
                  quickFilter === "mismatches"
                    ? "bg-danger text-brand-fg"
                    : "text-danger hover:bg-danger-soft"
                }`}
              >
                Mismatches ({invalidCount})
              </button>
            )}
          </div>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter narration (e.g. BAJAJ, SWIGGY, GST)..."
            className="w-60 rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs text-text-primary focus:border-brand focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-xs font-medium text-text-muted hover:text-text-primary"
            >
              Clear
            </button>
          )}
          <span className="text-[11px] tabular-nums text-text-muted">
            {visibleRows.length} shown
          </span>
        </div>

        {normalizedQuery.length >= 2 && visibleRows.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <LedgerCombobox
              value={bulkLedger}
              onChange={setBulkLedger}
              ledgers={ledgers}
              placeholder="Counter-Ledger (e.g. Loan EMI)"
              className="w-44 rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs text-text-primary focus:border-brand focus:outline-none"
            />
            <select
              value={bulkVoucherType}
              onChange={(e) =>
                setBulkVoucherType(
                  e.target.value as "" | "Payment" | "Receipt" | "Contra"
                )
              }
              className="rounded-lg border border-border-subtle bg-surface-card px-2 py-1.5 text-xs text-text-primary focus:border-brand focus:outline-none"
            >
              <option value="">Keep type</option>
              <option value="Payment">Payment</option>
              <option value="Receipt">Receipt</option>
              <option value="Contra">Contra</option>
            </select>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-text-muted">
              <input
                type="checkbox"
                checked={saveAsRule}
                onChange={(e) => setSaveAsRule(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border-subtle"
              />
              Auto-fill rule
            </label>
            <button
              type="button"
              onClick={handleBulkSubmit}
              disabled={bulkApplying || !bulkLedger.trim()}
              className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover disabled:opacity-50"
            >
              Apply to {visibleRows.length}
            </button>
          </div>
        )}
      </div>

      {/* Scrollable Table with Sticky Header (fills remaining height) */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-border-subtle bg-surface-muted text-[11px] uppercase tracking-wider text-text-muted">
            <tr>
              <th className="w-8 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={allIncluded}
                  onChange={(e) => onToggleAll(e.target.checked)}
                  title="Include / exclude all rows"
                  className="h-3.5 w-3.5 rounded border-border-subtle"
                />
              </th>
              <th className="px-2 py-2.5">#</th>
              <th className="px-2 py-2.5">Date</th>
              <th className="px-2 py-2.5">Narration</th>
              <th className="px-2 py-2.5 text-right">Withdrawal</th>
              <th className="px-2 py-2.5 text-right">Deposit</th>
              <th className="px-2 py-2.5 text-right">Balance</th>
              <th className="px-2 py-2.5">Voucher Type</th>
              <th className="px-2 py-2.5">Counter-Ledger</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle/70">
            {visibleRows.map((row) => {
              const rowBg = !row.included
                ? "bg-surface-muted/40 opacity-50"
                : row.is_valid
                ? "hover:bg-surface-muted/50"
                : "bg-danger-soft hover:bg-danger-soft";

              return (
                <tr key={row.id} className={rowBg}>
                  <td className="px-3 py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={row.included}
                      onChange={(e) =>
                        onUpdateRow(row.id, { included: e.target.checked }, true)
                      }
                      className="h-3.5 w-3.5 rounded border-border-subtle"
                    />
                  </td>
                  <td className="px-2 py-1.5 tabular-nums text-text-muted">
                    {row.id + 1}
                  </td>
                  <td className="px-2 py-1">
                    <input
                      type="text"
                      value={row.date}
                      onChange={(e) => onUpdateRow(row.id, { date: e.target.value })}
                      className="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 font-mono tabular-nums text-text-primary hover:border-border-subtle focus:border-brand focus:bg-surface-card focus:outline-none"
                    />
                  </td>
                  <td className="min-w-[240px] px-2 py-1">
                    <input
                      type="text"
                      value={row.narration}
                      onChange={(e) =>
                        onUpdateRow(row.id, { narration: e.target.value })
                      }
                      className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-text-primary hover:border-border-subtle focus:border-brand focus:bg-surface-card focus:outline-none"
                    />
                    {row.included && !row.is_valid && (
                      <div className="px-1.5 text-[11px] font-semibold text-danger-text">
                        Balance mismatch: diff ₹{formatINR(row.balance_diff)}
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-1 text-right">
                    <input
                      type="text"
                      value={row.withdrawal}
                      onChange={(e) =>
                        onUpdateRow(row.id, { withdrawal: e.target.value }, true)
                      }
                      className="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono tabular-nums text-danger hover:border-border-subtle focus:border-brand focus:bg-surface-card focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-1 text-right">
                    <input
                      type="text"
                      value={row.deposit}
                      onChange={(e) =>
                        onUpdateRow(row.id, { deposit: e.target.value }, true)
                      }
                      className="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono tabular-nums text-accent hover:border-border-subtle focus:border-brand focus:bg-surface-card focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-1 text-right">
                    <input
                      type="text"
                      value={row.balance}
                      onChange={(e) =>
                        onUpdateRow(row.id, { balance: e.target.value }, true)
                      }
                      className="w-28 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono font-semibold tabular-nums text-text-primary hover:border-border-subtle focus:border-brand focus:bg-surface-card focus:outline-none"
                    />
                  </td>
                  <td className="px-2 py-1">
                    <select
                      value={row.voucher_type}
                      onChange={(e) => {
                        const vType = e.target.value as TxRow["voucher_type"];
                        onUpdateRow(row.id, {
                          voucher_type: vType,
                          counter_ledger:
                            vType === "Contra" &&
                            row.counter_ledger === "Suspense A/c"
                              ? "Cash"
                              : row.counter_ledger,
                        });
                      }}
                      className="rounded-md border border-border-subtle bg-surface-card px-2 py-1 font-medium text-text-primary focus:border-brand focus:outline-none"
                    >
                      <option value="Payment">Payment</option>
                      <option value="Receipt">Receipt</option>
                      <option value="Contra">Contra</option>
                    </select>
                  </td>
                  <td className="px-2 py-1">
                    <LedgerCombobox
                      value={row.counter_ledger}
                      onChange={(val) =>
                        onUpdateRow(row.id, { counter_ledger: val })
                      }
                      ledgers={ledgers}
                      className="w-36 rounded-md border border-border-subtle bg-surface-card px-2 py-1 text-text-primary focus:border-brand focus:outline-none"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
