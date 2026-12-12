import Link from "next/link";
import { InfoPageLayout } from "@/components/InfoPageLayout";

export default function PricingPage() {
  return (
    <InfoPageLayout
      title="Simple Pricing"
      subtitle="Transparent plans built for individual CAs and accounting firms. Details coming soon."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-border-subtle bg-surface-page p-6">
          <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Starter
          </div>
          <div className="mt-2 text-3xl font-extrabold text-text-primary">
            Free Trial
          </div>
          <p className="mt-2 text-xs text-text-muted">
            Test Lekha Desk on your real client bank statements before committing.
          </p>
          <ul className="mt-5 space-y-2 text-xs text-text-primary">
            <li>✓ Digital PDF parsing &amp; 100% balance checksum</li>
            <li>✓ Bulk ledger assign &amp; auto-fill rules</li>
            <li>✓ TallyPrime XML export (Alt + O)</li>
          </ul>
          <Link
            href="/signup"
            className="mt-6 block w-full rounded-lg bg-brand px-4 py-2.5 text-center text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
          >
            Start Free Account
          </Link>
        </div>

        <div className="rounded-xl border border-brand bg-surface-card p-6">
          <div className="inline-flex rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-text">
            For CA Firms
          </div>
          <div className="mt-2 text-3xl font-extrabold text-text-primary">
            Custom Firm Plan
          </div>
          <p className="mt-2 text-xs text-text-muted">
            Unlimited statements, multi-staff access, and WhatsApp ingestion.
          </p>
          <ul className="mt-5 space-y-2 text-xs text-text-primary">
            <li>✓ Unlimited bank statement uploads</li>
            <li>✓ Shared firm ledger rules &amp; inbox</li>
            <li>✓ Priority WhatsApp onboarding &amp; support</li>
          </ul>
          <Link
            href="/contact"
            className="mt-6 block w-full rounded-lg border border-border-subtle bg-surface-muted px-4 py-2.5 text-center text-xs font-semibold text-text-primary transition hover:bg-border-subtle/50"
          >
            Contact Sales
          </Link>
        </div>
      </div>
    </InfoPageLayout>
  );
}
