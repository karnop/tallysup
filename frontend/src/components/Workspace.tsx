"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Landmark,
  Pencil,
  Receipt,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { API_BASE, AuthUser, authHeaders } from "@/lib/auth";
import { StatementItem } from "@/lib/accounting";
import { Navbar } from "./Navbar";
import { UploadForm } from "./UploadModal";
import { WhatsAppModal } from "./WhatsAppModal";

interface WorkspaceProps {
  user: AuthUser;
  onLogout: () => void;
}

const PAGE_LIMIT = 20;

interface GroupedStatements {
  label: string;
  items: StatementItem[];
}

function groupByDate(items: StatementItem[]): GroupedStatements[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfToday.getDate() - 1);
  const startOfLast7 = new Date(startOfToday);
  startOfLast7.setDate(startOfToday.getDate() - 7);
  const startOfLastMonth = new Date(startOfToday);
  startOfLastMonth.setDate(startOfToday.getDate() - 30);

  const buckets: Record<string, StatementItem[]> = {
    Today: [],
    Yesterday: [],
    "Last 7 Days": [],
    "Last Month": [],
    Earlier: [],
  };

  for (const item of items) {
    const dt = new Date(item.created_at);
    if (dt >= startOfToday) {
      buckets["Today"].push(item);
    } else if (dt >= startOfYesterday) {
      buckets["Yesterday"].push(item);
    } else if (dt >= startOfLast7) {
      buckets["Last 7 Days"].push(item);
    } else if (dt >= startOfLastMonth) {
      buckets["Last Month"].push(item);
    } else {
      buckets["Earlier"].push(item);
    }
  }

  return (["Today", "Yesterday", "Last 7 Days", "Last Month", "Earlier"] as const)
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

export function Workspace({ user, onLogout }: WorkspaceProps) {
  const router = useRouter();

  const [statements, setStatements] = useState<StatementItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [listLoading, setListLoading] = useState(true);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waLinked, setWaLinked] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [debugLogs, setDebugLogs] = useState<string[]>([]);

  // Inline card rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [renaming, setRenaming] = useState(false);

  const loadStatements = useCallback(
    async (targetPage: number) => {
      setListLoading(true);
      try {
        const res = await fetch(
          `${API_BASE}/statements?page=${targetPage}&limit=${PAGE_LIMIT}`,
          { headers: authHeaders() }
        );
        if (res.status === 401) {
          onLogout();
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        setStatements(Array.isArray(data.statements) ? data.statements : []);
        setTotalPages(typeof data.total_pages === "number" ? data.total_pages : 1);
        setPage(typeof data.page === "number" ? data.page : targetPage);
      } finally {
        setListLoading(false);
      }
    },
    [onLogout]
  );

  useEffect(() => {
    loadStatements(1);
    fetch(`${API_BASE}/whatsapp/status`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d.linked === "boolean") setWaLinked(d.linked);
      })
      .catch(() => {});
  }, [loadStatements]);

  async function handleParse(file: File, password: string): Promise<boolean> {
    setUploading(true);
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
        onLogout();
        return false;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to parse PDF.");
        setDebugLogs(Array.isArray(data.debug) ? data.debug : []);
        return false;
      }
      if (data.id) {
        router.push(`/statements/${data.id}`);
      } else {
        loadStatements(1);
      }
      return true;
    } catch {
      setError("Could not connect to backend.");
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function handleRenameSubmit(id: string) {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    setRenaming(true);
    try {
      const res = await fetch(`${API_BASE}/statements/${id}/rename`, {
        method: "PATCH",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ filename: trimmed }),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (res.ok) {
        setStatements((prev) =>
          prev.map((s) => (s.id === id ? { ...s, filename: trimmed } : s))
        );
      }
    } finally {
      setRenaming(false);
      setEditingId(null);
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`${API_BASE}/statements/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (res.status === 401) {
      onLogout();
      return;
    }
    if (res.ok) {
      loadStatements(page);
    }
  }

  const groups = groupByDate(statements);

  return (
    <div className="min-h-screen bg-surface-page">
      <Navbar
        user={user}
        waLinked={waLinked}
        onOpenUpload={() => {
          setError(null);
          setDebugLogs([]);
          setUploadModalOpen(true);
        }}
        onOpenWhatsApp={() => setWaModalOpen(true)}
        onLogout={onLogout}
      />

      {/* Horizontal Category Bar (Google Drive / Docs style) */}
      <div className="border-b border-border-subtle bg-surface-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-4 overflow-x-auto sm:gap-6">
            <div className="relative flex shrink-0 items-center gap-2 py-3.5 text-xs font-semibold text-brand sm:text-sm">
              <Landmark className="h-4 w-4" />
              <span>Bank Statements</span>
              <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand" />
            </div>

            {(
              [
                { id: "receipts", label: "Receipts", Icon: Receipt },
                { id: "invoices", label: "Invoices", Icon: FileText },
                { id: "gst", label: "GST Returns", Icon: FileSpreadsheet },
              ] as const
            ).map(({ id, label, Icon }) => (
              <span
                key={id}
                aria-disabled="true"
                className="flex shrink-0 cursor-default select-none items-center gap-1.5 py-3.5 text-xs font-normal text-text-muted/50 sm:text-sm"
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                <span className="text-[10px]">(Soon)</span>
              </span>
            ))}
          </div>

          {statements.length > 0 && (
            <button
              type="button"
              onClick={() => loadStatements(page)}
              title="Refresh statements"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs font-medium text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${listLoading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Drive Content */}
      <main className="mx-auto max-w-6xl px-4 py-7">
        {!user.is_plan_active && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-text">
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

        {listLoading && statements.length === 0 ? (
          <div className="py-20 text-center text-sm text-text-muted">
            Loading your bank statements...
          </div>
        ) : statements.length === 0 ? (
          <div className="mx-auto max-w-2xl py-8">
            <UploadForm
              loading={uploading}
              error={error}
              debugLogs={debugLogs}
              onParse={handleParse}
            />
          </div>
        ) : (
          <div className="space-y-8">
            {/* Clean Google Docs-style Grouped Statement Boxes */}
            {groups.map((group) => (
              <section key={group.label}>
                <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-text-muted">
                  {group.label}
                </h2>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => {
                    const isEditing = editingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="group flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-card px-4 py-3.5 shadow-2xs transition hover:border-brand/40 hover:shadow-sm"
                      >
                        {/* Bank Statement Icon */}
                        <Link
                          href={`/statements/${item.id}`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-brand transition group-hover:bg-brand group-hover:text-brand-fg"
                          aria-label={`Open ${item.filename}`}
                        >
                          <Landmark className="h-5 w-5" />
                        </Link>

                        {/* Statement Name or Inline Rename with Save Button */}
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                handleRenameSubmit(item.id);
                              }}
                              className="flex items-center gap-1.5"
                            >
                              <input
                                type="text"
                                autoFocus
                                value={editingName}
                                disabled={renaming}
                                onChange={(e) => setEditingName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") setEditingId(null);
                                }}
                                className="min-w-0 flex-1 rounded-md border border-brand bg-surface-page px-2 py-1 text-xs font-semibold text-text-primary focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={renaming || !editingName.trim()}
                                title="Save name"
                                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-brand px-2 py-1 text-[11px] font-semibold text-brand-fg transition hover:bg-brand-hover disabled:opacity-50"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                title="Cancel"
                                className="rounded-md p-1 text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </form>
                          ) : (
                            <Link
                              href={`/statements/${item.id}`}
                              className="block truncate text-sm font-semibold text-text-primary hover:underline"
                              title={item.filename}
                            >
                              {item.filename}
                            </Link>
                          )}
                        </div>

                        {/* Action Buttons: Edit Name + Delete (Dustbin) */}
                        {!isEditing && (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              title="Edit name"
                              onClick={() => {
                                setEditingId(item.id);
                                setEditingName(item.filename);
                              }}
                              className="rounded-lg p-1.5 text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="Delete statement"
                              onClick={() => handleDelete(item.id)}
                              className="rounded-lg p-1.5 text-text-muted transition hover:bg-danger-soft hover:text-danger"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border-subtle pt-4">
                <button
                  type="button"
                  disabled={page <= 1 || listLoading}
                  onClick={() => loadStatements(page - 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-card px-3.5 py-2 text-xs font-semibold text-text-primary transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Previous
                </button>

                <span className="text-xs font-medium text-text-muted">
                  Page <span className="font-bold text-text-primary">{page}</span> of{" "}
                  <span className="font-bold text-text-primary">{totalPages}</span>
                </span>

                <button
                  type="button"
                  disabled={page >= totalPages || listLoading}
                  onClick={() => loadStatements(page + 1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface-card px-3.5 py-2 text-xs font-semibold text-text-primary transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {uploadModalOpen && (
        <UploadForm
          isModal
          loading={uploading}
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
    </div>
  );
}
