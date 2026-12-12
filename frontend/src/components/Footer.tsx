import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-border-subtle bg-surface-card">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 md:grid-cols-4">
          {/* Brand Column */}
          <div>
            <Link href="/" className="inline-flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-xs font-bold text-brand-fg">
                L
              </span>
              <span className="text-base font-bold tracking-tight text-text-primary">
                Lekha Desk
              </span>
            </Link>
            <p className="mt-3 text-xs leading-relaxed text-text-muted">
              Bank statement PDFs to TallyPrime-ready XML vouchers in seconds. Built for Indian Chartered Accountants.
            </p>
          </div>

          {/* Product */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">
              Product
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-text-muted">
              <li>
                <Link href="/home" className="transition hover:text-text-primary">
                  Watch Demo
                </Link>
              </li>
              <li>
                <Link href="/pricing" className="transition hover:text-text-primary">
                  Pricing
                </Link>
              </li>
              <li>
                <Link href="/login" className="transition hover:text-text-primary">
                  Sign In
                </Link>
              </li>
              <li>
                <Link href="/signup" className="transition hover:text-text-primary">
                  Create Account
                </Link>
              </li>
            </ul>
          </div>

          {/* Trust & Legal */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">
              Trust &amp; Legal
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-text-muted">
              <li>
                <Link href="/privacy" className="transition hover:text-text-primary">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="transition hover:text-text-primary">
                  Terms of Service
                </Link>
              </li>
            </ul>
          </div>

          {/* Support */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-primary">
              Support
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-text-muted">
              <li>
                <Link href="/contact" className="transition hover:text-text-primary">
                  Contact Us
                </Link>
              </li>
              <li className="text-[11px]">
                PDFs are parsed in memory and deleted immediately.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-6 text-xs text-text-muted">
          <span>© {new Date().getFullYear()} Lekha Desk. All rights reserved.</span>
          <span>Made for Indian CAs &amp; Accounting Firms</span>
        </div>
      </div>
    </footer>
  );
}
