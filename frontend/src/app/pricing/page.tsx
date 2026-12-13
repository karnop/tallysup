import Link from "next/link";
import { InfoPageLayout } from "@/components/InfoPageLayout";

export default function PricingPage() {
  return (
    <InfoPageLayout
      title="Simple Annual Pricing"
      subtitle="One transparent plan for Indian CAs & accounting firms — no per-page fees, no surprises."
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-border-subtle bg-surface-page p-6">
          <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Free Trial
          </div>
          <div className="mt-2 text-3xl font-extrabold text-text-primary">
            ₹0{" "}
            <span className="text-sm font-medium text-text-muted">/ 14 days</span>
          </div>
          <p className="mt-2 text-xs text-text-muted">
            Test Lekha Desk on your real client bank statements before paying anything.
          </p>
          <ul className="mt-5 space-y-2 text-xs text-text-primary">
            <li>✓ Digital PDF parsing &amp; 100% running balance checksum</li>
            <li>✓ Bulk ledger assign &amp; auto-fill keyword rules</li>
            <li>✓ WhatsApp PDF forwarding &amp; TallyPrime XML export</li>
          </ul>
          <Link
            href="/signup"
            className="mt-6 block w-full rounded-lg border border-border-subtle bg-surface-card px-4 py-2.5 text-center text-xs font-semibold text-text-primary transition hover:bg-surface-muted"
          >
            Start 14-Day Free Trial
          </Link>
        </div>

        <div className="rounded-xl border-2 border-brand bg-surface-card p-6 shadow-xs">
          <div className="inline-flex rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent-text">
            Annual Plan
          </div>
          <div className="mt-2 text-3xl font-extrabold text-text-primary">
            ₹1,999{" "}
            <span className="text-sm font-medium text-text-muted">/ year</span>
          </div>
          <p className="mt-2 text-xs text-text-muted">
            Full access to Lekha Desk for 12 months — less than ₹167/month.
          </p>
          <ul className="mt-5 space-y-2 text-xs text-text-primary">
            <li>✓ Unlimited bank statement PDFs &amp; TallyPrime XML exports</li>
            <li>✓ WhatsApp multi-PDF forwarding + password-protected PDFs</li>
            <li>✓ Saved auto-fill ledger rules &amp; statements inbox</li>
            <li>✓ Priority WhatsApp onboarding &amp; support</li>
          </ul>
          <Link
            href="/contact"
            className="mt-6 block w-full rounded-lg bg-brand px-4 py-2.5 text-center text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
          >
            Contact Sales to Activate
          </Link>
        </div>
      </div>
    </InfoPageLayout>
  );
}
