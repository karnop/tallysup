"use client";

import Link from "next/link";
import { AuthUser } from "@/lib/auth";
import { BrandLogo } from "./BrandLogo";

interface NavbarProps {
  user: AuthUser;
  activeFilename?: string;
  sidebarOpen: boolean;
  waLinked: boolean;
  onToggleSidebar: () => void;
  onOpenUpload: () => void;
  onOpenWhatsApp: () => void;
  onLogout: () => void;
}

export function Navbar({
  user,
  activeFilename,
  sidebarOpen,
  waLinked,
  onToggleSidebar,
  onOpenUpload,
  onOpenWhatsApp,
  onLogout,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface-card">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            className="rounded-lg border border-border-subtle bg-surface-card px-2 py-1 text-xs font-semibold text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
          >
            {sidebarOpen ? "«" : "»"}
          </button>

          <BrandLogo size="sm" />

          {activeFilename && (
            <div className="hidden items-center gap-2 text-xs text-text-muted sm:flex">
              <span>/</span>
              <span className="max-w-[260px] truncate font-medium text-text-primary">
                {activeFilename}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {!user.is_plan_active ? (
            <Link
              href="/contact"
              className="hidden rounded-full bg-danger-soft px-2.5 py-1 text-[11px] font-semibold text-danger-text transition hover:opacity-80 sm:inline-flex"
            >
              Plan Expired
            </Link>
          ) : user.plan === "trial" && user.plan_expires_at ? (
            <Link
              href="/pricing"
              className="hidden rounded-full bg-warning-soft px-2.5 py-1 text-[11px] font-semibold text-warning-text transition hover:opacity-80 sm:inline-flex"
            >
              Trial •{" "}
              {Math.max(
                1,
                Math.ceil(
                  (new Date(user.plan_expires_at).getTime() - Date.now()) /
                    (1000 * 60 * 60 * 24)
                )
              )}
              d left
            </Link>
          ) : null}

          <button
            type="button"
            onClick={onOpenWhatsApp}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-card px-3 py-1.5 text-xs font-semibold text-text-primary transition hover:bg-surface-muted"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                waLinked ? "bg-accent" : "bg-text-muted/40"
              }`}
            />
            WhatsApp
          </button>

          <button
            type="button"
            onClick={onOpenUpload}
            className="rounded-lg bg-brand px-3.5 py-1.5 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
          >
            + Upload PDF
          </button>

          <Link
            href="/home"
            className="hidden text-xs font-medium text-text-muted transition hover:text-text-primary md:inline"
          >
            Demo
          </Link>

          <div className="hidden h-5 w-px bg-border-subtle sm:block" />

          <div className="hidden text-right sm:block">
            <div className="text-xs font-semibold leading-tight text-text-primary">
              {user.name}
            </div>
            <div className="text-[11px] leading-tight text-text-muted">
              {user.email}
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="rounded-lg border border-border-subtle bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
