"use client";

import { useEffect, useState } from "react";
import { API_BASE, authHeaders } from "@/lib/auth";

interface WhatsAppStatus {
  linked: boolean;
  phone_e164?: string;
  bot_number?: string;
}

interface LinkCodeResp {
  code: string;
  bot_number: string;
  wa_link: string;
  expires_in_seconds: number;
}

interface WhatsAppModalProps {
  onClose: () => void;
  onStatusChange: (linked: boolean) => void;
  onUnauthorized: () => void;
}

export function WhatsAppModal({
  onClose,
  onStatusChange,
  onUnauthorized,
}: WhatsAppModalProps) {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [linkCode, setLinkCode] = useState<LinkCodeResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fetchStatus() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/whatsapp/status`, {
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (!res.ok) {
        setError("Failed to load WhatsApp status.");
        return;
      }
      const data: WhatsAppStatus = await res.json();
      setStatus(data);
      onStatusChange(data.linked);
    } catch {
      setError("Could not connect to backend.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerateCode() {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/whatsapp/link-code`, {
        method: "POST",
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to generate link code.");
        return;
      }
      setLinkCode(data);
    } catch {
      setError("Could not generate link code.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleUnlink() {
    setUnlinking(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/whatsapp/unlink`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      if (res.ok) {
        setStatus({ linked: false, bot_number: status?.bot_number });
        setLinkCode(null);
        onStatusChange(false);
      }
    } finally {
      setUnlinking(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface-card p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-text-primary">
              WhatsApp PDF Ingestion
            </h2>
            <p className="mt-0.5 text-xs text-text-muted">
              Forward client bank statement PDFs on WhatsApp — they parse straight into your inbox.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-sm text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-text">
            {error}
          </div>
        )}

        {loading ? (
          <p className="py-6 text-center text-xs text-text-muted">Checking status...</p>
        ) : status?.linked ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border-subtle bg-accent-soft p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-accent-text">
                <span>✓</span> Connected to WhatsApp
              </div>
              <div className="mt-1 font-mono text-sm font-semibold text-text-primary">
                +{status.phone_e164}
              </div>
              <p className="mt-2 text-xs text-text-muted">
                Forward any digital bank statement PDF to{" "}
                <span className="font-mono font-semibold text-text-primary">
                  {status.bot_number || "the Lekha Desk WhatsApp number"}
                </span>{" "}
                and click Refresh in your Statements Inbox.
              </p>
            </div>

            <button
              type="button"
              onClick={handleUnlink}
              disabled={unlinking}
              className="w-full rounded-lg border border-danger-border bg-surface-card px-4 py-2 text-xs font-semibold text-danger transition hover:bg-danger-soft disabled:opacity-50"
            >
              {unlinking ? "Unlinking..." : "Unlink WhatsApp Number"}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {!linkCode ? (
              <button
                type="button"
                onClick={handleGenerateCode}
                disabled={generating}
                className="w-full rounded-xl bg-brand px-4 py-2.5 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover disabled:opacity-50"
              >
                {generating ? "Generating Code..." : "Generate 6-Digit Link Code"}
              </button>
            ) : (
              <div className="space-y-3 rounded-xl border border-border-subtle bg-surface-muted/60 p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Send this message on WhatsApp (valid 10 mins)
                </div>
                <div className="rounded-lg border border-border-subtle bg-surface-card px-4 py-3 text-center font-mono text-lg font-bold tracking-widest text-text-primary">
                  LINK {linkCode.code}
                </div>
                {linkCode.wa_link ? (
                  <a
                    href={linkCode.wa_link}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full rounded-lg bg-accent px-4 py-2.5 text-center text-xs font-semibold text-brand-fg transition hover:bg-accent-hover"
                  >
                    Open WhatsApp &amp; Send Code →
                  </a>
                ) : (
                  <p className="text-center text-[11px] text-text-muted">
                    Send <span className="font-mono font-semibold">LINK {linkCode.code}</span> to your configured Lekha Desk WhatsApp bot number.
                  </p>
                )}
                <button
                  type="button"
                  onClick={fetchStatus}
                  className="w-full rounded-lg border border-border-subtle bg-surface-card px-3 py-2 text-xs font-semibold text-text-primary transition hover:bg-surface-muted"
                >
                  I&apos;ve Sent It — Check Connection
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
