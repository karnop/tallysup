"use client";

import { useState, useEffect, FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  API_BASE,
  AuthUser,
  authHeaders,
  clearToken,
  fetchCurrentUser,
} from "@/lib/auth";

interface TxRow {
  id: number;
  date: string;
  narration: string;
  withdrawal: string;
  deposit: string;
  balance: string;
  is_valid: boolean;
  balance_diff: string;
  voucher_type: "Payment" | "Receipt" | "Contra";
  counter_ledger: string;
  included: boolean;
}

interface ParseSummary {
  total_rows: number;
  invalid_rows: number;
  is_fully_verified: boolean;
  total_withdrawal: string;
  total_deposit: string;
  opening_balance: string;
  closing_balance: string;
}

function toPaise(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  const num = Number(cleaned);
  if (!cleaned || Number.isNaN(num)) return 0;
  return Math.round(num * 100);
}

function fromPaise(p: number): string {
  const sign = p < 0 ? "-" : "";
  const abs = Math.abs(p);
  const rupees = Math.floor(abs / 100);
  const paise = abs % 100;
  return `${sign}${rupees}.${String(paise).padStart(2, "0")}`;
}

function formatINR(val: string): string {
  const num = Number(val.replace(/,/g, ""));
  if (Number.isNaN(num)) return val;
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function recompute(
  rows: TxRow[],
  openingBalanceStr: string
): { rows: TxRow[]; summary: ParseSummary } {
  const hasOpening = openingBalanceStr.trim() !== "";
  let prevBal: number | null = hasOpening ? toPaise(openingBalanceStr) : null;
  let openingBal = prevBal ?? 0;
  let closingBal = prevBal ?? 0;
  let totalWdl = 0;
  let totalDep = 0;
  let invalidCount = 0;
  let includedCount = 0;

  const updated = rows.map((row) => {
    if (!row.included) {
      return { ...row, is_valid: true, balance_diff: "0.00" };
    }
    includedCount++;
    const wdl = Math.abs(toPaise(row.withdrawal));
    const dep = Math.abs(toPaise(row.deposit));
    const bal = toPaise(row.balance);

    totalWdl += wdl;
    totalDep += dep;
    closingBal = bal;

    if (prevBal === null) {
      openingBal = bal + wdl - dep;
      prevBal = bal;
      return { ...row, is_valid: true, balance_diff: "0.00" };
    }

    const expected = prevBal - wdl + dep;
    const diff = bal - expected;
    const isValid = diff === 0;
    if (!isValid) invalidCount++;
    prevBal = bal;

    return {
      ...row,
      is_valid: isValid,
      balance_diff: fromPaise(diff),
    };
  });

  return {
    rows: updated,
    summary: {
      total_rows: includedCount,
      invalid_rows: invalidCount,
      is_fully_verified: invalidCount === 0 && includedCount > 0,
      total_withdrawal: fromPaise(totalWdl),
      total_deposit: fromPaise(totalDep),
      opening_balance: fromPaise(openingBal),
      closing_balance: fromPaise(closingBal),
    },
  };
}

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [bankLedger, setBankLedger] = useState("HDFC Bank");
  const [educationalMode, setEducationalMode] = useState(false);

  const [openingBalance, setOpeningBalance] = useState("");
  const [rows, setRows] = useState<TxRow[]>([]);
  const [summary, setSummary] = useState<ParseSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);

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
    });
    return () => {
      mounted = false;
    };
  }, [router]);

  function handleLogout() {
    clearToken();
    router.replace("/login");
  }

  async function handleParse(e: FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a bank statement PDF.");
      return;
    }

    setLoading(true);
    setError(null);
    setDebugLogs([]);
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
        handleLogout();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to parse PDF.");
        setDebugLogs(Array.isArray(data.debug) ? data.debug : []);
        setRows([]);
        setSummary(null);
        return;
      }
      const initialRows: TxRow[] = (data.rows || []).map((r: Omit<TxRow, "included">) => ({
        ...r,
        included: true,
      }));
      setOpeningBalance(data.summary?.opening_balance || "");
      setSummary(data.summary);
      setRows(initialRows);
    } catch {
      setError("Could not connect to Go backend on localhost:8080. Is it running?");
    } finally {
      setLoading(false);
    }
  }

  function updateRow(id: number, patch: Partial<TxRow>, shouldRecompute = false) {
    setRows((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, ...patch } : r));
      if (!shouldRecompute) return next;
      const result = recompute(next, openingBalance);
      setSummary(result.summary);
      return result.rows;
    });
  }

  function toggleAllIncluded(checked: boolean) {
    setRows((prev) => {
      const next = prev.map((r) => ({ ...r, included: checked }));
      const result = recompute(next, openingBalance);
      setSummary(result.summary);
      return result.rows;
    });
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
      a.download = "hdfc_tally.xml";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Export failed. Check that Go backend is running on localhost:8080.");
    } finally {
      setExporting(false);
    }
  }

  const allIncluded = rows.length > 0 && rows.every((r) => r.included);

  if (authChecking) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <div className="text-sm text-slate-500">Loading TallySup...</div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            TallySup
          </h1>
          <p className="text-sm text-slate-500">
            Upload a digital bank statement PDF, verify balances, edit any field inline, and download TallyPrime XML.
          </p>
        </div>

        {user && (
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-sm font-semibold text-slate-800">{user.name}</div>
              <div className="text-xs text-slate-500">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Logout
            </button>
          </div>
        )}
      </header>

      {/* Upload Card */}
      <form
        onSubmit={handleParse}
        className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-6">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Bank Statement PDF
            </label>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-slate-700"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
              PDF Password (Optional)
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank if none"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loading || !file}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Parsing PDF..." : "Parse Statement"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <div className="font-medium">{error}</div>
            {debugLogs.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-red-800 underline">
                  Show parser debug logs ({debugLogs.length})
                </summary>
                <pre className="mt-2 max-h-48 overflow-auto rounded bg-red-100/70 p-2 font-mono text-[11px] text-red-900">
                  {debugLogs.join("\n")}
                </pre>
              </details>
            )}
          </div>
        )}
      </form>

      {/* Summary & Export Controls */}
      {summary && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-xs text-slate-500">Included Rows</div>
                <div className="text-lg font-bold">
                  {summary.total_rows}
                  {summary.total_rows !== rows.length && (
                    <span className="ml-1 text-xs font-normal text-slate-400">
                      / {rows.length}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Total Withdrawals</div>
                <div className="text-lg font-bold text-rose-600">
                  ₹{formatINR(summary.total_withdrawal)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Total Deposits</div>
                <div className="text-lg font-bold text-emerald-600">
                  ₹{formatINR(summary.total_deposit)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Closing Balance</div>
                <div className="text-lg font-bold text-slate-900">
                  ₹{formatINR(summary.closing_balance)}
                </div>
              </div>
            </div>

            {summary.is_fully_verified ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3.5 py-1.5 text-xs font-semibold text-emerald-800">
                ✓ 100% Balance Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-100 px-3.5 py-1.5 text-xs font-semibold text-red-800">
                ! {summary.invalid_rows} Balance Mismatch{summary.invalid_rows === 1 ? "" : "es"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Bank Ledger Name (in Tally)
                </label>
                <input
                  type="text"
                  value={bankLedger}
                  onChange={(e) => setBankLedger(e.target.value)}
                  className="w-64 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium focus:border-slate-900 focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 pb-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={educationalMode}
                  onChange={(e) => setEducationalMode(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                TallyPrime Educational Mode (clamp dates to 1st/2nd/31st)
              </label>
            </div>

            <button
              type="button"
              onClick={handleExportXML}
              disabled={exporting || summary.total_rows === 0}
              className="rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {exporting ? "Generating XML..." : "Download Tally XML"}
            </button>
          </div>
        </section>
      )}

      {/* Transaction Table */}
      {rows.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="w-8 px-3 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={allIncluded}
                      onChange={(e) => toggleAllIncluded(e.target.checked)}
                      title="Include / exclude all rows"
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                  </th>
                  <th className="px-2 py-3">#</th>
                  <th className="px-2 py-3">Date</th>
                  <th className="px-2 py-3">Narration</th>
                  <th className="px-2 py-3 text-right">Withdrawal</th>
                  <th className="px-2 py-3 text-right">Deposit</th>
                  <th className="px-2 py-3 text-right">Balance</th>
                  <th className="px-2 py-3">Voucher Type</th>
                  <th className="px-2 py-3">Counter-Ledger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const rowBg = !row.included
                    ? "bg-slate-50/70 opacity-50"
                    : row.is_valid
                    ? "hover:bg-slate-50"
                    : "bg-red-50 hover:bg-red-100/70";

                  return (
                    <tr key={row.id} className={rowBg}>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={row.included}
                          onChange={(e) =>
                            updateRow(row.id, { included: e.target.checked }, true)
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300"
                        />
                      </td>
                      <td className="px-2 py-2 text-xs text-slate-400">{row.id + 1}</td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={row.date}
                          onChange={(e) => updateRow(row.id, { date: e.target.value })}
                          className="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 font-mono text-xs text-slate-700 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="min-w-[260px] px-2 py-1.5">
                        <input
                          type="text"
                          value={row.narration}
                          onChange={(e) => updateRow(row.id, { narration: e.target.value })}
                          className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-slate-800 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                        {row.included && !row.is_valid && (
                          <div className="px-1.5 text-[11px] font-semibold text-red-700">
                            Balance mismatch: diff ₹{formatINR(row.balance_diff)}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="text"
                          value={row.withdrawal}
                          onChange={(e) =>
                            updateRow(row.id, { withdrawal: e.target.value }, true)
                          }
                          className="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono text-xs text-rose-700 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="text"
                          value={row.deposit}
                          onChange={(e) =>
                            updateRow(row.id, { deposit: e.target.value }, true)
                          }
                          className="w-24 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono text-xs text-emerald-700 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <input
                          type="text"
                          value={row.balance}
                          onChange={(e) =>
                            updateRow(row.id, { balance: e.target.value }, true)
                          }
                          className="w-28 rounded border border-transparent bg-transparent px-1.5 py-1 text-right font-mono text-xs font-medium text-slate-900 hover:border-slate-300 focus:border-slate-900 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={row.voucher_type}
                          onChange={(e) => {
                            const vType = e.target.value as TxRow["voucher_type"];
                            updateRow(row.id, {
                              voucher_type: vType,
                              counter_ledger:
                                vType === "Contra" && row.counter_ledger === "Suspense A/c"
                                  ? "Cash"
                                  : row.counter_ledger,
                            });
                          }}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium focus:border-slate-900 focus:outline-none"
                        >
                          <option value="Payment">Payment</option>
                          <option value="Receipt">Receipt</option>
                          <option value="Contra">Contra</option>
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={row.counter_ledger}
                          onChange={(e) =>
                            updateRow(row.id, { counter_ledger: e.target.value })
                          }
                          className="w-40 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs focus:border-slate-900 focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
