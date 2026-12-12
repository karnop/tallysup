"use client";

import Link from "next/link";
import { AuthUser } from "@/lib/auth";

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

          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-xs font-bold text-brand-fg">
              L
            </span>
            <span className="text-base font-bold tracking-tight text-text-primary">
              Lekha Desk
            </span>
          </div>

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
