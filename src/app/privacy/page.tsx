import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — Hisaab",
  description:
    "How Hisaab handles your local-first financial data, optional cloud sync, email OTP verification, and Google Sign-In.",
};

export default function PrivacyPolicyPage() {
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
              href="/terms"
              className="text-xs font-medium text-ink-muted hover:text-ink"
            >
              Terms of Service
            </Link>
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-ink">
            Privacy Policy
          </h1>
          <p className="text-xs text-ink-muted">
            Effective Date: December 22, 2026 · Hisaab (hisaab.byfalguni.com)
          </p>
        </header>

        <article className="space-y-6 text-sm leading-relaxed text-ink-muted">
          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              1. Local-First by Default
            </h2>
            <p>
              Hisaab is designed as a local-first personal and community finance
              suite (Wallet, Invoice Studio, Udhaar/Debt, Calculators, Books &amp;
              Chanda, and Trip Expenses). By default, all records you create are
              stored strictly on your own device using IndexedDB (Dexie.js). You
              can use Hisaab 100% offline without creating an account.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              2. Information We Collect (Optional Cloud Sync Only)
            </h2>
            <p>
              If you choose to create an account or sign in for multi-device
              cloud sync, we collect only the minimum information required to
              authenticate you and sync your ledger:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-ink">Account Details:</strong> Your
                display name and email address (and profile photo URL if you
                choose Sign in with Google).
              </li>
              <li>
                <strong className="text-ink">Synced Financial Records:</strong>{" "}
                Only the entries, books, invoices, debts, and settings you create
                inside Hisaab so they can be restored across your devices.
              </li>
              <li>
                <strong className="text-ink">Security Metadata:</strong> Basic
                session tokens and verification codes (6-digit email OTPs) used
                strictly to protect your account.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              3. Google Sign-In &amp; Email Verification
            </h2>
            <p>
              When you choose <strong className="text-ink">Continue with Google</strong>,
              Hisaab requests only standard identity scopes (
              <code className="font-mono text-xs">openid</code>,{" "}
              <code className="font-mono text-xs">email</code>, and{" "}
              <code className="font-mono text-xs">profile</code>) to identify
              your account. We never access your Gmail messages, Google Drive,
              Contacts, or Calendar. When you sign up with email and password,
              we send a 6-digit verification code via Resend to confirm you own
              the email address.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              4. How We Use &amp; Store Data
            </h2>
            <p>
              Synced data is stored securely in Neon PostgreSQL and served over
              HTTPS via Cloudflare Workers. We never sell, rent, or share your
              personal or financial data with advertisers, data brokers, or
              third-party marketing networks.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              5. Data Deletion &amp; Control
            </h2>
            <p>
              You remain in full control of your data at all times. Inside the
              app under <strong className="text-ink">Cloud Sync &amp; Account</strong>,
              you can permanently delete your cloud account and all synced cloud
              records with one confirmation. Deleting your cloud account leaves
              your local on-device records untouched until you clear browser or
              app storage.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-display text-base font-bold text-ink">
              6. Contact
            </h2>
            <p>
              For privacy questions or data deletion requests, contact{" "}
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
