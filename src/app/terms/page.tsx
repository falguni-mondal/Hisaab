import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — Hisaab",
  description:
    "Terms of Service governing use of the Hisaab personal and community finance suite.",
};

export default function TermsOfServicePage() {
  return (
    <main className="min-h-dvh bg-canvas text-ink px-4 py-10 md:py-14">
      <div className="max-w-2xl mx-auto space-y-8">
        <header className="space-y-3 border-b border-border pb-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Link
              href="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-accent hover:underline"
            >
              ← Back to Hisaab
            </Link>
            <Link
              href="/privacy"
              className="text-xs font-medium text-ink-muted hover:text-ink"
            >
              Privacy Policy
            </Link>
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-ink">
            Terms of Service
          </h1>
          <p className="text-xs text-ink-muted">
            Effective Date: December 22, 2026 · Hisaab (hisaab.byfalguni.com)
          </p>
        </header>

        <article className="space-y-6 text-sm leading-relaxed text-ink-muted">
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing or using Hisaab (web, PWA, or mobile application),
              you agree to these Terms of Service and our{" "}
              <Link href="/privacy" className="text-accent hover:underline">
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              2. Nature of the Service
            </h2>
            <p>
              Hisaab is a record-keeping, invoicing, and financial calculation
              utility. Hisaab does not hold funds, process payments, or provide
              licensed accounting, tax, or legal advice. You are solely
              responsible for verifying GST calculations, invoices, and ledger
              totals before filing or sharing them externally.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              3. Accounts &amp; Cloud Sync
            </h2>
            <p>
              Cloud sync is optional. If you register an account, you must
              provide a real, valid email address that you own and keep your
              credentials secure. We may block disposable or invalid email
              domains to protect service reliability.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              4. Ownership of Your Data
            </h2>
            <p>
              You retain 100% ownership of all records, invoices, books, and
              files you enter into Hisaab. You may export or delete your cloud
              account at any time from within the application.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              5. Availability &amp; Liability
            </h2>
            <p>
              Hisaab is provided &ldquo;as is&rdquo; without warranties of any
              kind. While we take care to protect local and synced data, we
              recommend keeping periodic backups of critical financial records.
              To the maximum extent permitted by law, Hisaab and its developer
              are not liable for indirect or consequential losses resulting from
              use of the app.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              6. Contact
            </h2>
            <p>
              Questions about these Terms can be sent to{" "}
              <a
                href="mailto:byfalguni@gmail.com"
                className="text-accent font-medium hover:underline"
              >
                byfalguni@gmail.com
              </a>
              .
            </p>
          </section>
        </article>
      </div>
    </main>
  );
}
