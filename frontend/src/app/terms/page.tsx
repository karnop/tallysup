import { InfoPageLayout } from "@/components/InfoPageLayout";

export default function TermsPage() {
  return (
    <InfoPageLayout
      title="Terms of Service"
      subtitle="Usage terms for Lekha Desk."
    >
      <div className="space-y-5 text-sm leading-relaxed text-text-muted">
        <section>
          <h2 className="text-base font-bold text-text-primary">
            1. Accounting Verification Responsibility
          </h2>
          <p className="mt-1.5">
            Lekha Desk provides automated extraction, running-balance verification,
            and TallyPrime XML generation to accelerate bookkeeping. Chartered
            Accountants and users remain responsible for reviewing ledger mappings
            and balances before final filing.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-text-primary">
            2. Acceptable Use
          </h2>
          <p className="mt-1.5">
            You agree to upload only bank statements you are authorized to process
            on behalf of yourself or your clients.
          </p>
        </section>

        <section>
          <h2 className="text-base font-bold text-text-primary">
            3. Updates
          </h2>
          <p className="mt-1.5">
            Complete terms, billing clauses, and service-level details will be
            updated here prior to general release.
          </p>
        </section>
      </div>
    </InfoPageLayout>
  );
}
