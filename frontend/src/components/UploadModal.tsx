"use client";

import { FormEvent, useState } from "react";

interface UploadFormProps {
  loading: boolean;
  error: string | null;
  debugLogs: string[];
  onParse: (file: File, password: string) => Promise<boolean>;
  onClose?: () => void;
  isModal?: boolean;
}

export function UploadForm({
  loading,
  error,
  debugLogs,
  onParse,
  onClose,
  isModal = false,
}: UploadFormProps) {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    const ok = await onParse(file, password);
    if (ok) {
      setFile(null);
      setPassword("");
      onClose?.();
    }
  }

  const card = (
    <form
      onSubmit={handleSubmit}
      className="w-full rounded-xl border border-border-subtle bg-surface-card p-6 shadow-sm"
    >
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-text-primary">
            Upload Bank Statement PDF
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">
            Digital PDFs from HDFC, IDFC FIRST, BOB, Standard Chartered &amp; more. PDFs are deleted immediately after parsing.
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-sm text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
          >
            ✕
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
        <div className="md:col-span-6">
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            PDF Statement
          </label>
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="block w-full rounded-lg border border-border-subtle bg-surface-muted/50 px-3 py-2 text-xs text-text-primary file:mr-3 file:rounded-md file:border-0 file:bg-brand file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-brand-fg hover:file:bg-brand-hover"
          />
        </div>

        <div className="md:col-span-3">
          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            Password (Optional)
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="If protected"
            className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs text-text-primary focus:border-brand focus:outline-none"
          />
        </div>

        <div className="md:col-span-3">
          <button
            type="submit"
            disabled={loading || !file}
            className="w-full rounded-lg bg-brand px-4 py-2.5 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Parsing PDF..." : "Parse Statement"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger-text">
          <div className="font-semibold">{error}</div>
          {debugLogs.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer font-semibold underline">
                Show parser debug logs ({debugLogs.length})
              </summary>
              <pre className="mt-2 max-h-44 overflow-auto rounded bg-surface-card/70 p-2 font-mono text-[11px]">
                {debugLogs.join("\n")}
              </pre>
            </details>
          )}
        </div>
      )}
    </form>
  );

  if (!isModal) return card;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="w-full max-w-2xl">{card}</div>
    </div>
  );
}
