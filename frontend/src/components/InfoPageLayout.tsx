import Link from "next/link";
import { Footer } from "./Footer";

interface InfoPageLayoutProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function InfoPageLayout({ title, subtitle, children }: InfoPageLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-surface-page text-text-primary">
      <header className="border-b border-border-subtle bg-surface-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-brand-fg">
              L
            </span>
            <span className="text-lg font-bold tracking-tight text-text-primary">
              Lekha Desk
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-xs font-semibold text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
            >
              Get Started
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12">
        <div className="mb-8">
          <h1 className="text-3xl font-extrabold tracking-tight text-text-primary">
            {title}
          </h1>
          <p className="mt-2 text-sm text-text-muted">{subtitle}</p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-surface-card p-6 shadow-xs sm:p-8">
          {children}
        </div>
      </main>

      <Footer />
    </div>
  );
}
