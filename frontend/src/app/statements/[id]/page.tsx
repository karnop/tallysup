"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import {
  API_BASE,
  AuthUser,
  authHeaders,
  clearToken,
  fetchCurrentUser,
} from "@/lib/auth";
import {
  formatINR,
  LedgerRule,
  ParseSummary,
  recompute,
  StatementItem,
  TallyLedger,
  TxRow,
} from "@/lib/accounting";
import { TransactionTable } from "@/components/TransactionTable";
import { LedgerCombobox } from "@/components/LedgerCombobox";
import { BrandLogo } from "@/components/BrandLogo";

export default function StatementEditorPage() {
  const params = useParams<{ id: string }>();
  const statementId = params?.id;
  const router = useRouter();

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [drawerOpen, setDrawerOpen] = useState(true);
  const [ledgersOpen, setLedgersOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const [filename, setFilename] = useState("");
  const [bankLedger, setBankLedger] = useState("HDFC Bank");
  const [educationalMode, setEducationalMode] = useState(false);
  const [openingBalance, setOpeningBalance] = useState("");
  const [summary, setSummary] = useState<ParseSummary | null>(null);
  const [rows, setRows] = useState<TxRow[]>([]);

  const [rules, setRules] = useState<LedgerRule[]>([]);
  const [ledgers, setLedgers] = useState<TallyLedger[]>([]);
  const [importingLedgers, setImportingLedgers] = useState(false);
  const xmlInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogout = useCallback(() => {
    clearToken();
    router.replace("/login");
  }, [router]);

  const loadRules = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/rules`, { headers: authHeaders() });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setRules(Array.isArray(data.rules) ? data.rules : []);
    } catch {
      // ignore
    }
  }, [handleLogout]);

  const loadLedgers = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/ledgers`, { headers: authHeaders() });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setLedgers(Array.isArray(data.ledgers) ? data.ledgers : []);
    } catch {
      // ignore
    }
  }, [handleLogout]);

  const loadStatement = useCallback(async () => {
    if (!statementId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/statements/${statementId}`, {
        headers: authHeaders(),
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data: StatementItem & { message?: string } = await res.json();
      if (!res.ok) {
        setError(data.message || "Statement not found.");
        return;
      }
      setFilename(data.filename);
      setBankLedger(data.bank_ledger_name || "HDFC Bank");
      setOpeningBalance(data.opening_balance || data.summary?.opening_balance || "");
      setSummary(data.summary);
      setRows((data.rows || []).map((r) => ({ ...r, included: r.included ?? true })));
      setDirty(false);
    } catch {
      setError("Could not load statement from backend.");
    } finally {
      setLoading(false);
    }
  }, [statementId, handleLogout]);

  useEffect(() => {
    let mounted = true;
    fetchCurrentUser().then((u) => {
      if (!mounted) return;
      if (!u) {
        router.replace("/login");
        return;
      }
      setUser(u);
      setAuthChecking(false);
      loadStatement();
      loadRules();
      loadLedgers();
    });
    return () => {
      mounted = false;
    };
  }, [router, loadStatement, loadRules, loadLedgers]);

  async function handleRenameBlur() {
    const trimmed = filename.trim();
    if (!trimmed || !statementId) return;
    await fetch(`${API_BASE}/statements/${statementId}/rename`, {
      method: "PATCH",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ filename: trimmed }),
    }).catch(() => {});
  }

  function updateRow(id: number, patch: Partial<TxRow>, shouldRecompute = false) {
    setDirty(true);
    setSavedNotice(false);
    setRows((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, ...patch } : r));
      if (!shouldRecompute) return next;
      const result = recompute(next, openingBalance);
      setSummary(result.summary);
      return result.rows;
    });
  }

  function toggleAll(checked: boolean) {
    setDirty(true);
    setSavedNotice(false);
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r, included: checked }));
      const result = recompute(next, openingBalance);
      setSummary(result.summary);
      return result.rows;
    });
  }

  async function handleBulkApply(
    keyword: string,
    counterLedger: string,
    voucherType: "" | "Payment" | "Receipt" | "Contra",
    saveAsRule: boolean
  ) {
    const kwUpper = keyword.toUpperCase();
    setRows((prev) =>
      prev.map((r) => {
        if (!r.narration.toUpperCase().includes(kwUpper)) return r;
        return {
          ...r,
          counter_ledger: counterLedger,
          voucher_type: voucherType || r.voucher_type,
        };
      })
    );
    setDirty(true);
    setSavedNotice(false);

    if (saveAsRule && keyword.length >= 2) {
      const res = await fetch(`${API_BASE}/rules`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          keyword,
          counter_ledger: counterLedger,
          voucher_type: voucherType,
        }),
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) loadRules();
    }
  }

  async function handleDeleteRule(id: string) {
    const res = await fetch(`${API_BASE}/rules/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (res.status === 401) {
      handleLogout();
      return;
    }
    if (res.ok) setRules((prev) => prev.filter((r) => r.id !== id));
  }

  async function handleImportLedgers(file: File) {
    setImportingLedgers(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_BASE}/ledgers/import`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to import Tally Masters XML.");
        return;
      }
      setLedgers(Array.isArray(data.ledgers) ? data.ledgers : []);
    } catch {
      setError("Could not upload Tally Masters XML.");
    } finally {
      setImportingLedgers(false);
    }
  }

  async function handleSaveChanges() {
    if (!statementId || !summary) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/statements/${statementId}`, {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          bank_ledger_name: bankLedger.trim() || "HDFC Bank",
          summary,
          rows,
        }),
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message || "Failed to save changes.");
        return;
      }
      setDirty(false);
      setSavedNotice(true);
    } catch {
      setError("Could not save changes to backend.");
    } finally {
      setSaving(false);
    }
  }

  async function handleExportXML() {
    const activeRows = rows.filter((r) => r.included);
    if (activeRows.length === 0) {
      setError("Select at least one row to export.");
      return;
    }
    setExporting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/export-xml`, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          statement_id: statementId || "",
          bank_ledger_name: bankLedger.trim() || "HDFC Bank",
          educational_mode: educationalMode,
          rows: activeRows,
        }),
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setError(errData.message || "Failed to export Tally XML.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "tally_vouchers.xml";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Export failed. Check that backend is running.");
    } finally {
      setExporting(false);
    }
  }

  if (authChecking || !user) {
    return (
      <main className="flex h-screen items-center justify-center bg-surface-page">
        <div className="text-sm text-text-muted">Loading Lekha Desk...</div>
      </main>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-surface-page">
      {/* Minimal Focus Top Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border-subtle bg-surface-card px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandLogo size="sm" href="/" />
          <span className="text-border-subtle">/</span>
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Statements</span>
          </Link>
          <span className="text-border-subtle">/</span>
          <input
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            onBlur={handleRenameBlur}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            placeholder="Statement name"
            className="w-52 truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-text-primary hover:border-border-subtle focus:border-brand focus:bg-surface-page focus:outline-none sm:w-80"
          />
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          title={drawerOpen ? "Hide panel" : "Show panel"}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
        >
          {drawerOpen ? (
            <PanelRightClose className="h-4 w-4" />
          ) : (
            <PanelRightOpen className="h-4 w-4" />
          )}
          <span className="hidden sm:inline">{drawerOpen ? "Hide" : "Panel"}</span>
        </button>
      </header>

      {/* Full-Height Workspace + Calm Minimal Right Sidebar */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main Full-Height Records Area */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4">
          {!user.is_plan_active && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2 text-xs text-danger-text">
              <span>
                <span className="font-semibold">Your plan is expired, please contact sales.</span>{" "}
                Renew (₹1,999/year) to export TallyPrime XML.
              </span>
              <Link href="/contact" className="font-semibold underline">
                Contact Sales →
              </Link>
            </div>
          )}

          {error && (
            <div className="shrink-0 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2 text-xs font-medium text-danger-text">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex flex-1 items-center justify-center text-sm text-text-muted">
              Loading transactions...
            </div>
          ) : !summary ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3">
              <p className="text-sm text-text-muted">Statement not found.</p>
              <Link
                href="/"
                className="rounded-lg border border-border-subtle bg-surface-card px-3.5 py-1.5 text-xs font-semibold text-text-primary hover:bg-surface-muted"
              >
                ← Back to Statements
              </Link>
            </div>
          ) : (
            <>
              {/* Quiet, Single-Line KPI Strip */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-4 rounded-xl border border-border-subtle bg-surface-card px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-5">
                  <div>
                    <span className="text-text-muted">Rows </span>
                    <span className="font-semibold tabular-nums text-text-primary">
                      {summary.total_rows}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted">Withdrawals </span>
                    <span className="font-mono font-semibold tabular-nums text-danger">
                      ₹{formatINR(summary.total_withdrawal)}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted">Deposits </span>
                    <span className="font-mono font-semibold tabular-nums text-accent">
                      ₹{formatINR(summary.total_deposit)}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted">Closing </span>
                    <span className="font-mono font-semibold tabular-nums text-text-primary">
                      ₹{formatINR(summary.closing_balance)}
                    </span>
                  </div>
                </div>

                {summary.is_fully_verified ? (
                  <span className="text-xs font-medium text-accent-text">
                    ✓ Balance Verified
                  </span>
                ) : (
                  <span className="text-xs font-medium text-danger-text">
                    ! {summary.invalid_rows} Mismatch
                    {summary.invalid_rows === 1 ? "" : "es"}
                  </span>
                )}
              </div>

              {/* Full-Height Vouchers Table */}
              <TransactionTable
                rows={rows}
                invalidCount={summary.invalid_rows}
                ledgers={ledgers}
                onUpdateRow={updateRow}
                onToggleAll={toggleAll}
                onBulkApply={handleBulkApply}
              />
            </>
          )}
        </main>

        {/* Minimalistic Right Sidebar */}
        {drawerOpen && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-border-subtle bg-surface-card">
            {/* Top Controls: Save + Export */}
            <div className="space-y-5 p-4">
              {/* Save Changes */}
              <div>
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  disabled={saving || !dirty}
                  className={`flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                    dirty
                      ? "bg-brand text-brand-fg hover:bg-brand-hover"
                      : "border border-border-subtle bg-surface-muted/60 text-text-muted"
                  } disabled:cursor-not-allowed`}
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : savedNotice ? "Saved" : dirty ? "Save Changes" : "All Changes Saved"}
                </button>
              </div>

              {/* Export Section */}
              <div className="space-y-3 border-t border-border-subtle pt-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Export
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-text-muted">
                    Bank Ledger Name
                  </label>
                  <LedgerCombobox
                    value={bankLedger}
                    onChange={(val) => {
                      setBankLedger(val);
                      setDirty(true);
                      setSavedNotice(false);
                    }}
                    ledgers={ledgers.filter(
                      (l) =>
                        l.parent.toLowerCase().includes("bank") ||
                        l.name.toLowerCase().includes("bank")
                    )}
                    placeholder="HDFC Bank"
                    className="w-full rounded-lg border border-border-subtle bg-surface-page px-2.5 py-1.5 text-xs font-medium text-text-primary focus:border-brand focus:bg-surface-card focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-text-muted">
                  <input
                    type="checkbox"
                    checked={educationalMode}
                    onChange={(e) => setEducationalMode(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-border-subtle"
                  />
                  Educational Mode (1st/2nd/31st)
                </label>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleExportXML}
                    disabled={exporting || !summary || summary.total_rows === 0}
                    className="flex w-full items-center justify-between rounded-lg border border-border-subtle bg-surface-card px-3 py-2.5 text-left text-xs font-semibold text-text-primary transition hover:border-brand hover:bg-surface-muted disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2">
                      <Download className="h-3.5 w-3.5 text-text-muted" />
                      {exporting ? "Exporting..." : "Tally XML"}
                    </span>
                    <span className="text-[10px] font-normal text-text-muted">Alt+O</span>
                  </button>

                  <button
                    type="button"
                    disabled
                    className="flex w-full cursor-not-allowed items-center justify-between rounded-lg border border-border-subtle bg-surface-muted/40 px-3 py-2.5 text-left text-xs text-text-muted"
                  >
                    <span className="flex items-center gap-2">
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Tally XLSX
                    </span>
                    <span className="text-[10px]">Soon</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom-Pinned Collapsible Tools (Minimized by Default) */}
            <div className="mt-auto border-t border-border-subtle">
              {/* Tally Ledgers Accordion */}
              <div className="border-b border-border-subtle">
                <button
                  type="button"
                  onClick={() => setLedgersOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-text-muted transition hover:bg-surface-muted/60 hover:text-text-primary"
                >
                  <span>Tally Ledgers ({ledgers.length})</span>
                  {ledgersOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" />
                  )}
                </button>
                {ledgersOpen && (
                  <div className="space-y-2 bg-surface-page/60 px-4 pb-3 pt-1">
                    <input
                      ref={xmlInputRef}
                      type="file"
                      accept=".xml,text/xml,application/xml"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleImportLedgers(f);
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      disabled={importingLedgers}
                      onClick={() => xmlInputRef.current?.click()}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border-subtle bg-surface-card px-2.5 py-1.5 text-[11px] font-medium text-text-primary transition hover:bg-surface-muted disabled:opacity-50"
                    >
                      <Upload className="h-3 w-3" />
                      {importingLedgers ? "Importing..." : "Import Master.xml"}
                    </button>
                    <p className="text-[10px] text-text-muted">
                      TallyPrime: Alt+E → Masters → XML
                    </p>
                  </div>
                )}
              </div>

              {/* Auto-Fill Rules Accordion */}
              <div>
                <button
                  type="button"
                  onClick={() => setRulesOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-text-muted transition hover:bg-surface-muted/60 hover:text-text-primary"
                >
                  <span>Auto-Fill Rules ({rules.length})</span>
                  {rulesOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronUp className="h-3.5 w-3.5" />
                  )}
                </button>
                {rulesOpen && (
                  <div className="max-h-44 overflow-y-auto bg-surface-page/60 px-4 pb-3 pt-1">
                    {rules.length === 0 ? (
                      <p className="text-[11px] text-text-muted">
                        Filter narrations &amp; bulk-assign to save rules.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {rules.map((rule) => (
                          <li
                            key={rule.id}
                            className="group flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-surface-card px-2 py-1 text-[11px]"
                          >
                            <span className="min-w-0 truncate">
                              <span className="font-mono font-semibold text-text-primary">
                                {rule.keyword}
                              </span>
                              <span className="mx-1 text-text-muted">→</span>
                              <span className="text-text-muted">{rule.counter_ledger}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteRule(rule.id)}
                              title="Delete rule"
                              className="rounded p-0.5 text-text-muted opacity-0 transition hover:text-danger group-hover:opacity-100"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>

    </div>
  );
}
