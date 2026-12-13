"use client";

import { useRef } from "react";
import { LedgerRule, StatementItem, TallyLedger } from "@/lib/accounting";

interface SidebarProps {
  inbox: StatementItem[];
  inboxLoading: boolean;
  activeId: string | null;
  rules: LedgerRule[];
  ledgers: TallyLedger[];
  importingLedgers: boolean;
  onRefreshInbox: () => void;
  onSelectStatement: (id: string) => void;
  onDeleteStatement: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onImportLedgers: (file: File) => void;
}

export function Sidebar({
  inbox,
  inboxLoading,
  activeId,
  rules,
  ledgers,
  importingLedgers,
  onRefreshInbox,
  onSelectStatement,
  onDeleteStatement,
  onDeleteRule,
  onImportLedgers,
}: SidebarProps) {
  const xmlInputRef = useRef<HTMLInputElement>(null);
  return (
    <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-72">
      {/* Statements Inbox */}
      <div className="rounded-xl border border-border-subtle bg-surface-card p-3.5 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            Statements ({inbox.length})
          </h2>
          <button
            type="button"
            onClick={onRefreshInbox}
            className="text-[11px] font-medium text-text-muted transition hover:text-text-primary"
          >
            Refresh
          </button>
        </div>

        {inboxLoading && inbox.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-muted">Loading...</p>
        ) : inbox.length === 0 ? (
          <p className="py-6 text-center text-xs text-text-muted">
            No statements yet. Click &ldquo;+ Upload PDF&rdquo; to start.
          </p>
        ) : (
          <ul className="max-h-[48vh] space-y-1.5 overflow-y-auto pr-0.5">
            {inbox.map((item) => {
              const isActive = item.id === activeId;
              return (
                <li
                  key={item.id}
                  className={`group rounded-lg border p-2.5 transition ${
                    isActive
                      ? "border-brand bg-surface-muted"
                      : "border-border-subtle hover:bg-surface-muted/60"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectStatement(item.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-text-primary">
                          {item.filename}
                        </span>
                        {item.source === "whatsapp" && (
                          <span
                            title="Received via WhatsApp"
                            className="shrink-0 rounded bg-accent-soft px-1 py-0.5 text-[9px] font-bold text-accent-text"
                          >
                            WA
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                        <span className="tabular-nums">{item.summary.total_rows} rows</span>
                        <span>•</span>
                        {item.status === "exported" ? (
                          <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent-text">
                            Exported
                          </span>
                        ) : (
                          <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning-text">
                            Needs Review
                          </span>
                        )}
                        {item.summary.is_fully_verified && (
                          <span className="font-bold text-accent" title="100% Balance Verified">
                            ✓
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[10px] text-text-muted">
                        {new Date(item.created_at).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteStatement(item.id)}
                      title="Delete statement"
                      className="rounded p-1 text-xs text-text-muted opacity-0 transition hover:bg-danger-soft hover:text-danger group-hover:opacity-100"
                    >
                      ✕
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Saved Auto-Fill Ledger Rules */}
      <div className="rounded-xl border border-border-subtle bg-surface-card p-3.5 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            Auto-Fill Rules ({rules.length})
          </h2>
        </div>

        {rules.length === 0 ? (
          <p className="py-2 text-xs text-text-muted">
            Filter narrations &amp; bulk-assign a ledger to auto-fill future uploads.
          </p>
        ) : (
          <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
            {rules.map((rule) => (
              <li
                key={rule.id}
                className="group flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-muted/50 px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0 truncate">
                  <span className="font-mono font-semibold text-text-primary">
                    {rule.keyword}
                  </span>
                  <span className="mx-1.5 text-text-muted">→</span>
                  <span className="font-medium text-accent-text">
                    {rule.counter_ledger}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteRule(rule.id)}
                  title="Delete rule"
                  className="rounded p-0.5 text-text-muted opacity-0 transition hover:bg-danger-soft hover:text-danger group-hover:opacity-100"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* Tally Master Ledgers */}
      <div className="rounded-xl border border-border-subtle bg-surface-card p-3.5 shadow-xs">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            Tally Ledgers ({ledgers.length})
          </h2>
          <input
            ref={xmlInputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportLedgers(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={importingLedgers}
            onClick={() => xmlInputRef.current?.click()}
            className="rounded-md border border-border-subtle bg-surface-muted px-2 py-1 text-[11px] font-semibold text-text-primary transition hover:bg-border-subtle/60 disabled:opacity-50"
          >
            {importingLedgers ? "Importing..." : "Import XML"}
          </button>
        </div>
        <p className="text-[11px] leading-snug text-text-muted">
          In TallyPrime: <span className="font-mono font-semibold text-text-primary">Alt+E → Masters → XML</span>. Enables exact ledger autocomplete.
        </p>
      </div>
    </aside>
  );
}
