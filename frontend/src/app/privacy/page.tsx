import { InfoPageLayout } from "@/components/InfoPageLayout";

export default function PrivacyPage() {
  return (
    <InfoPageLayout
      title="Privacy Policy"
      subtitle="How Lekha Desk handles your account and client bank statement data."
    >
      <div className="space-y-5 text-sm leading-relaxed text-text-muted">
        <section>
          <h2 className="text-base font-bold text-text-primary">
            1. Bank Statement PDFs Are Never Stored
          </h2>
          <p className="mt-1.5">
            Uploaded PDF files are processed in a temporary file solely to extract
            transaction tables and are deleted immediately after parsing completes.
            PDF passwords are used only to unlock the document in memory and are
            never saved or logged.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-text-primary">
            2. Parsed Statement Data &amp; Rules
          </h2>
          <p className="mt-1.5">
            Extracted transaction rows and your saved auto-fill ledger rules are
            stored securely under your account so you can review, edit, and export
            TallyPrime XML anytime. You can delete any statement or rule permanently
            in one click.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-text-primary">
            3. Full Policy Coming Soon
          </h2>
          <p className="mt-1.5">
            We will publish full legal entity details, data retention schedules, and
            DPDP Act compliance terms here before public launch.
          </p>
        </section>
      </div>
    </InfoPageLayout>
  );
}
