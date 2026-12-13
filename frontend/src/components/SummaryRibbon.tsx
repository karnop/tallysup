"use client";

import { formatINR, ParseSummary } from "@/lib/accounting";

interface SummaryRibbonProps {
  summary: ParseSummary;
  totalParsedRows: number;
  bankLedger: string;
  educationalMode: boolean;
  hasActiveStatement: boolean;
  dirty: boolean;
  saving: boolean;
  savedNotice: boolean;
  exporting: boolean;
  onChangeBankLedger: (val: string) => void;
  onChangeEducationalMode: (val: boolean) => void;
  onSave: () => void;
  onExportXML: () => void;
}

export function SummaryRibbon({
  summary,
  totalParsedRows,
  bankLedger,
  educationalMode,
  hasActiveStatement,
  dirty,
  saving,
  savedNotice,
  exporting,
  onChangeBankLedger,
  onChangeEducationalMode,
  onSave,
  onExportXML,
}: SummaryRibbonProps) {
  return (
    <section className="rounded-xl border border-border-subtle bg-surface-card p-4 shadow-xs">
      {/* Top KPI Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border-subtle pb-3.5">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-[11px] font-medium text-text-muted">Rows</div>
            <div className="text-base font-bold tabular-nums text-text-primary">
              {summary.total_rows}
              {summary.total_rows !== totalParsedRows && (
                <span className="ml-1 text-xs font-normal text-text-muted">
                  / {totalParsedRows}
                </span>
              )}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-text-muted">Withdrawals</div>
            <div className="text-base font-bold tabular-nums text-danger">
              ₹{formatINR(summary.total_withdrawal)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-text-muted">Deposits</div>
            <div className="text-base font-bold tabular-nums text-accent">
              ₹{formatINR(summary.total_deposit)}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-text-muted">Closing Balance</div>
            <div className="text-base font-bold tabular-nums text-text-primary">
              ₹{formatINR(summary.closing_balance)}
            </div>
          </div>
        </div>

        {summary.is_fully_verified ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-text">
            ✓ 100% Balance Verified
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3 py-1 text-xs font-semibold text-danger-text">
            ! {summary.invalid_rows} Balance Mismatch
            {summary.invalid_rows === 1 ? "" : "es"}
          </span>
        )}
      </div>

      {/* Bottom Controls Row */}
      <div className="mt-3.5 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-text-muted">
              Bank Ledger Name (Tally)
            </label>
            <input
              type="text"
              list="tally-bank-ledgers"
              value={bankLedger}
              onChange={(e) => onChangeBankLedger(e.target.value)}
              className="w-52 rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-text-primary focus:border-brand focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 pb-1.5 text-xs text-text-muted">
            <input
              type="checkbox"
              checked={educationalMode}
              onChange={(e) => onChangeEducationalMode(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-border-subtle"
            />
            TallyPrime Educational Mode
          </label>
        </div>

        <div className="flex items-center gap-2">
          {hasActiveStatement && (
            <button
              type="button"
              onClick={onSave}
              disabled={saving || !dirty}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-card px-3.5 py-2 text-xs font-semibold text-text-primary transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {dirty && !saving && (
                <span className="h-1.5 w-1.5 rounded-full bg-warning" />
              )}
              {saving ? "Saving..." : savedNotice ? "Saved ✓" : "Save Changes"}
            </button>
          )}

          <button
            type="button"
            onClick={onExportXML}
            disabled={exporting || summary.total_rows === 0}
            className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-brand-fg transition hover:bg-accent-hover disabled:opacity-50"
          >
            {exporting ? "Generating XML..." : "Download Tally XML"}
          </button>
        </div>
      </div>
    </section>
  );
}
