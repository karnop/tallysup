import Link from "next/link";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="grid min-h-screen grid-cols-1 bg-surface-page lg:grid-cols-12">
      {/* Left Brand Showcase Panel */}
      <section className="hidden flex-col justify-between border-r border-showcase-border bg-showcase p-10 text-white lg:col-span-6 lg:flex xl:col-span-7">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-sm font-bold text-brand-fg">
              L
            </span>
            <span className="text-lg font-bold tracking-tight text-white">
              Lekha Desk
            </span>
          </Link>
        </div>

        <div className="max-w-lg">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-showcase-border bg-zinc-900 px-3 py-1 text-xs font-medium text-zinc-300">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Built for Indian CAs &amp; Accounting Firms
          </div>

          <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-white xl:text-4xl">
            Hours of bank statement entry. Done in 30 seconds.
          </h2>

          <p className="mt-4 text-sm leading-relaxed text-zinc-400">
            Stop typing hundreds of PDF rows into TallyPrime by hand. Upload digital
            bank statements, verify every rupee automatically, and export clean XML.
          </p>

          {/* Mini Verified Preview Card */}
          <div className="mt-8 rounded-2xl border border-showcase-border bg-zinc-900/80 p-5">
            <div className="flex items-center justify-between border-b border-showcase-border pb-3">
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  HDFC_Statement_Apr2025.pdf
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  85 transactions • Auto-classified
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-text">
                ✓ 100% Balance Verified
              </span>
            </div>

            <div className="mt-3 space-y-2 font-mono text-[11px]">
              <div className="flex items-center justify-between text-zinc-300">
                <span className="truncate">UPI / BAJAJ FINSERV EMI</span>
                <span className="ml-3 shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-accent">
                  Loan EMI
                </span>
              </div>
              <div className="flex items-center justify-between text-zinc-300">
                <span className="truncate">ATM WITHDRAWAL SELF</span>
                <span className="ml-3 shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-zinc-200">
                  Contra → Cash
                </span>
              </div>
              <div className="flex items-center justify-between text-zinc-300">
                <span className="truncate">NEFT CR / CLIENT INVOICE</span>
                <span className="ml-3 shrink-0 rounded bg-zinc-800 px-2 py-0.5 text-zinc-200">
                  Receipt
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-400">
          <span>✓ PDFs deleted immediately</span>
          <span>✓ Running balance checksum</span>
          <span>✓ TallyPrime Alt + O ready</span>
        </div>
      </section>

      {/* Right Auth Form Panel */}
      <section className="flex flex-col justify-between px-4 py-8 sm:px-8 lg:col-span-6 xl:col-span-5">
        <div className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 lg:invisible">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-xs font-bold text-brand-fg">
              L
            </span>
            <span className="text-base font-bold text-text-primary">Lekha Desk</span>
          </Link>
          <Link
            href="/home"
            className="text-xs font-medium text-text-muted transition hover:text-text-primary"
          >
            ← Watch Demo
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-8">
          <div className="rounded-2xl border border-border-subtle bg-surface-card p-7 shadow-sm sm:p-8">
            <div className="mb-6">
              <h1 className="text-2xl font-extrabold tracking-tight text-text-primary">
                {title}
              </h1>
              <p className="mt-1.5 text-xs text-text-muted">{subtitle}</p>
            </div>

            {children}

            <div className="mt-6 border-t border-border-subtle pt-5 text-center text-xs text-text-muted">
              {footer}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-4 text-[11px] text-text-muted">
          <Link href="/privacy" className="hover:text-text-primary">
            Privacy
          </Link>
          <span>•</span>
          <Link href="/terms" className="hover:text-text-primary">
            Terms
          </Link>
          <span>•</span>
          <Link href="/contact" className="hover:text-text-primary">
            Contact
          </Link>
        </div>
      </section>
    </div>
  );
}
