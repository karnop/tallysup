"use client";

import { useState, FormEvent, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { API_BASE, getToken, setToken } from "@/lib/auth";
import { AuthShell } from "@/components/AuthShell";

export default function SignupPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (getToken()) {
      router.replace("/");
    }
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to create account.");
        return;
      }
      setToken(data.token);
      router.replace("/");
    } catch {
      setError("Could not connect to backend on localhost:8080.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Get started in 30 seconds — upload your first bank statement PDF right away."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-text-primary underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-text-muted">
            Full Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="CA Sharma"
            className="w-full rounded-xl border border-border-subtle bg-surface-page px-3.5 py-2.5 text-sm text-text-primary transition focus:border-brand focus:bg-surface-card focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-text-muted">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ca@firm.in"
            className="w-full rounded-xl border border-border-subtle bg-surface-page px-3.5 py-2.5 text-sm text-text-primary transition focus:border-brand focus:bg-surface-card focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-text-muted">
            Password (min 6 characters)
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-xl border border-border-subtle bg-surface-page px-3.5 py-2.5 text-sm text-text-primary transition focus:border-brand focus:bg-surface-card focus:outline-none"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger-text">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-brand px-4 py-3 text-sm font-semibold text-brand-fg shadow-xs transition hover:bg-brand-hover disabled:opacity-50"
        >
          {loading ? "Creating account..." : "Create Free Account"}
        </button>
      </form>
    </AuthShell>
  );
}
