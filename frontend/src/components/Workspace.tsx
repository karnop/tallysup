"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { API_BASE, AuthUser, authHeaders } from "@/lib/auth";
import {
  LedgerRule,
  ParseSummary,
  recompute,
  StatementItem,
  TallyLedger,
  TxRow,
} from "@/lib/accounting";
import { Navbar } from "./Navbar";
import { Sidebar } from "./Sidebar";
import { UploadForm } from "./UploadModal";
import { SummaryRibbon } from "./SummaryRibbon";
import { TransactionTable } from "./TransactionTable";
import { WhatsAppModal } from "./WhatsAppModal";

interface WorkspaceProps {
  user: AuthUser;
  onLogout: () => void;
}

export function Workspace({ user, onLogout }: WorkspaceProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waLinked, setWaLinked] = useState(false);

  const [inbox, setInbox] = useState<StatementItem[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [rules, setRules] = useState<LedgerRule[]>([]);
  const [ledgers, setLedgers] = useState<TallyLedger[]>([]);
  const [importingLedgers, setImportingLedgers] = useState(false);

  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeFilename, setActiveFilename] = useState("");
  const [bankLedger, setBankLedger] = useState("HDFC Bank");
  const [educationalMode, setEducationalMode] = useState(false);
  const [openingBalance, setOpeningBalance] = useState("");
  const [rows, setRows] = useState<TxRow[]>([]);
  const [summary, setSummary] = useState<ParseSummary | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);

  const loadInbox = useCallback(async () => {
    setInboxLoading(true);
    try {
      const res = await fetch(`${API_BASE}/statements`, { headers: authHeaders() });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setInbox(Array.isArray(data.statements) ? data.statements : []);
    } finally {
      setInboxLoading(false);
    }
  }, [onLogout]);

  const loadRules = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/rules`, { headers: authHeaders() });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setRules(Array.isArray(data.rules) ? data.rules : []);
    } catch {
      // ignore
    }
  }, [onLogout]);

  const loadLedgers = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/ledgers`, { headers: authHeaders() });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setLedgers(Array.isArray(data.ledgers) ? data.ledgers : []);
    } catch {
      // ignore
    }
  }, [onLogout]);

  useEffect(() => {
    loadInbox();
    loadRules();
    loadLedgers();
    fetch(`${API_BASE}/whatsapp/status`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.linked === "boolean") setWaLinked(d.linked);
      })
      .catch(() => {});
  }, [loadInbox, loadRules, loadLedgers]);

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
        onLogout();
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

  async function handleParse(file: File, password: string): Promise<boolean> {
    setLoading(true);
    setError(null);
    setDebugLogs([]);
    setSavedNotice(false);
    try {
      const form = new FormData();
      form.append("file", file);
      if (password) form.append("password", password);

      const res = await fetch(`${API_BASE}/parse`, {
        method: "POST",
        headers: authHeaders(),
        body: form,
      });
      if (res.status === 401) {
        onLogout();
        return false;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to parse PDF.");
        setDebugLogs(Array.isArray(data.debug) ? data.debug : []);
        return false;
      }
      const initialRows: TxRow[] = (data.rows || []).map((r: TxRow) => ({
        ...r,
        included: r.included ?? true,
      }));
      setActiveId(data.id || null);
      setActiveFilename(data.filename || file.name);
      setBankLedger(data.bank_ledger_name || "HDFC Bank");
      setOpeningBalance(data.opening_balance || data.summary?.opening_balance || "");
      setSummary(data.summary);
      setRows(initialRows);
      setDirty(false);
      loadInbox();
      return true;
    } catch {
      setError("Could not connect to Go backend on localhost:8080.");
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function openStatement(id: string) {
    setLoading(true);
    setError(null);
    setDebugLogs([]);
    setSavedNotice(false);
    try {
      const res = await fetch(`${API_BASE}/statements/${id}`, {
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data: StatementItem & { message?: string } = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to load statement.");
        return;
      }
      setActiveId(data.id);
      setActiveFilename(data.filename);
      setBankLedger(data.bank_ledger_name || "HDFC Bank");
      setOpeningBalance(data.opening_balance || data.summary?.opening_balance || "");
      setSummary(data.summary);
      setRows((data.rows || []).map((r) => ({ ...r, included: r.included ?? true })));
      setDirty(false);
    } catch {
      setError("Failed to load statement from backend.");
    } finally {
      setLoading(false);
    }
  }

  async function deleteStatement(id: string) {
    try {
      const res = await fetch(`${API_BASE}/statements/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      setInbox((prev) => prev.filter((s) => s.id !== id));
      if (activeId === id) {
        setActiveId(null);
        setActiveFilename("");
        setRows([]);
        setSummary(null);
        setDirty(false);
      }
    } catch {
      setError("Failed to delete statement.");
    }
  }

  async function deleteRule(id: string) {
    try {
      const res = await fetch(`${API_BASE}/rules/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) return;
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch {
      setError("Failed to delete rule.");
    }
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
        onLogout();
        return;
      }
      if (res.ok) loadRules();
    }
  }

  async function handleSaveChanges() {
    if (!activeId || !summary) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/statements/${activeId}`, {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          bank_ledger_name: bankLedger.trim() || "HDFC Bank",
          summary,
          rows,
        }),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.message || "Failed to save changes.");
        return;
      }
      setDirty(false);
      setSavedNotice(true);
      loadInbox();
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
          statement_id: activeId || "",
          bank_ledger_name: bankLedger.trim() || "HDFC Bank",
          educational_mode: educationalMode,
          rows: activeRows,
        }),
      });
      if (res.status === 401) {
        onLogout();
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
      loadInbox();
    } catch {
      setError("Export failed. Check that Go backend is running.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface-page">
      <Navbar
        user={user}
        activeFilename={activeFilename}
        sidebarOpen={sidebarOpen}
        waLinked={waLinked}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        onOpenUpload={() => {
          setError(null);
          setDebugLogs([]);
          setUploadModalOpen(true);
        }}
        onOpenWhatsApp={() => setWaModalOpen(true)}
        onLogout={onLogout}
      />

      <div className="mx-auto flex max-w-[1600px] flex-col gap-5 px-4 py-5 lg:flex-row">
        {sidebarOpen && (
          <Sidebar
            inbox={inbox}
            inboxLoading={inboxLoading}
            activeId={activeId}
            rules={rules}
            ledgers={ledgers}
            importingLedgers={importingLedgers}
            onRefreshInbox={loadInbox}
            onSelectStatement={openStatement}
            onDeleteStatement={deleteStatement}
            onDeleteRule={deleteRule}
            onImportLedgers={handleImportLedgers}
          />
        )}

        <main className="min-w-0 flex-1 space-y-4">
          {!user.is_plan_active && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-text">
              <div>
                <span className="font-bold">Your plan is expired, please contact sales.</span>{" "}
                Renew your annual plan (₹1,999/year) to continue parsing PDFs and exporting TallyPrime XML.
              </div>
              <Link
                href="/contact"
                className="shrink-0 rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-brand-fg transition hover:opacity-90"
              >
                Contact Sales →
              </Link>
            </div>
          )}

          {error && !uploadModalOpen && (
            <div className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-text">
              <div className="font-semibold">{error}</div>
              {debugLogs.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer font-semibold underline">
                    Show parser debug logs ({debugLogs.length})
                  </summary>
                  <pre className="mt-2 max-h-40 overflow-auto rounded bg-surface-card/70 p-2 font-mono text-[11px]">
                    {debugLogs.join("\n")}
                  </pre>
                </details>
              )}
            </div>
          )}

          {!summary ? (
            <div className="mx-auto max-w-2xl py-8">
              <UploadForm
                loading={loading}
                error={error}
                debugLogs={debugLogs}
                onParse={handleParse}
              />
            </div>
          ) : (
            <>
              <SummaryRibbon
                summary={summary}
                totalParsedRows={rows.length}
                bankLedger={bankLedger}
                educationalMode={educationalMode}
                hasActiveStatement={Boolean(activeId)}
                dirty={dirty}
                saving={saving}
                savedNotice={savedNotice}
                exporting={exporting}
                onChangeBankLedger={(val) => {
                  setBankLedger(val);
                  setDirty(true);
                  setSavedNotice(false);
                }}
                onChangeEducationalMode={setEducationalMode}
                onSave={handleSaveChanges}
                onExportXML={handleExportXML}
              />

              <TransactionTable
                rows={rows}
                invalidCount={summary.invalid_rows}
                onUpdateRow={updateRow}
                onToggleAll={toggleAll}
                onBulkApply={handleBulkApply}
              />
            </>
          )}
        </main>
      </div>

      {uploadModalOpen && (
        <UploadForm
          isModal
          loading={loading}
          error={error}
          debugLogs={debugLogs}
          onParse={handleParse}
          onClose={() => setUploadModalOpen(false)}
        />
      )}

      {waModalOpen && (
        <WhatsAppModal
          onClose={() => setWaModalOpen(false)}
          onStatusChange={setWaLinked}
          onUnauthorized={onLogout}
        />
      )}

      {/* Autocomplete datalists populated from imported Tally Master.xml + rules */}
      <datalist id="tally-all-ledgers">
        {ledgers.map((l) => (
          <option key={l.name} value={l.name}>
            {l.parent ? `${l.name} (${l.parent})` : l.name}
          </option>
        ))}
      </datalist>
      <datalist id="tally-bank-ledgers">
        {ledgers
          .filter(
            (l) =>
              l.parent.toLowerCase().includes("bank") ||
              l.name.toLowerCase().includes("bank")
          )
          .map((l) => (
            <option key={l.name} value={l.name} />
          ))}
      </datalist>
    </div>
  );
}
