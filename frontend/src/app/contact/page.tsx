import { InfoPageLayout } from "@/components/InfoPageLayout";

export default function ContactPage() {
  return (
    <InfoPageLayout
      title="Contact Us"
      subtitle="Need help with a bank statement format, TallyPrime import, or firm onboarding?"
    >
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="rounded-xl border border-border-subtle bg-surface-page p-5">
          <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Email Support
          </div>
          <div className="mt-2 text-sm font-semibold text-text-primary">
            support@lekhadesk.in
          </div>
          <p className="mt-1 text-xs text-text-muted">
            Update with your official email address before launch.
          </p>
        </div>

        <div className="rounded-xl border border-border-subtle bg-surface-page p-5">
          <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
            WhatsApp Onboarding
          </div>
          <div className="mt-2 text-sm font-semibold text-text-primary">
            +91 XXXXX XXXXX
          </div>
          <p className="mt-1 text-xs text-text-muted">
            Mon–Sat, 10:00 AM – 7:00 PM IST.
          </p>
        </div>
      </div>
    </InfoPageLayout>
  );
}
