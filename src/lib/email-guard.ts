/**
 * Pre-send email validation guard for Hisaab.
 * Runs BEFORE Better Auth writes a user row or spends a Resend email credit:
 *  1. Strict syntax & length validation
 *  2. RFC-2606 reserved TLDs & test/fake/disposable provider label blocklist
 *  3. Common domain & TLD typo detection with actionable suggestions
 *  4. Live DNS MX check via Cloudflare DNS-over-HTTPS (Workers + Node native)
 */

const EMAIL_SYNTAX_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

const RESERVED_TLDS = new Set([
  "example",
  "invalid",
  "localhost",
  "local",
  "test",
  "internal",
  "lan",
]);

/** Blocked second-level domain labels (catches all TLD variants & subdomains). */
const BLOCKED_DOMAIN_LABELS = new Set([
  "example",
  "test",
  "fake",
  "asdf",
  "qwerty",
  "noemail",
  "none",
  "null",
  "sample",
  "demo",
  "invalid",
  "localhost",
  "mailinator",
  "guerrillamail",
  "guerrillamailblock",
  "sharklasers",
  "10minutemail",
  "tempmail",
  "temp-mail",
  "tempmailo",
  "tempmailaddress",
  "tmpmail",
  "yopmail",
  "trashmail",
  "dispostable",
  "disposablemail",
  "maildrop",
  "getnada",
  "mohmal",
  "throwawaymail",
  "fakeinbox",
  "burnermail",
  "mailnesia",
  "getairmail",
  "emailondeck",
  "dropmail",
  "inboxkitten",
  "mailsac",
  "mytemp",
  "tempinbox",
  "spamgourmet",
  "mailcatch",
  "mailforspam",
  "emailfake",
  "minutemailbox",
]);

const TYPO_LABEL_MAP: Record<string, string> = {
  gmial: "gmail",
  gamil: "gmail",
  gnail: "gmail",
  gmal: "gmail",
  gmai: "gmail",
  gmaill: "gmail",
  yaho: "yahoo",
  yahooo: "yahoo",
  outlok: "outlook",
  outllok: "outlook",
  hotmial: "hotmail",
  hotmal: "hotmail",
  iclod: "icloud",
  icoud: "icloud",
  protonmial: "protonmail",
  rediffmial: "rediffmail",
};

const MAJOR_COM_PROVIDERS = new Set([
  "gmail",
  "yahoo",
  "outlook",
  "hotmail",
  "icloud",
  "protonmail",
  "rediffmail",
]);

const TYPO_TLDS = new Set(["con", "cm", "om", "cmo", "ocm"]);

/** Verified exact major mail provider domains (skip live DoH MX round-trip). */
const TRUSTED_EXACT_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "outlook.in",
  "hotmail.com",
  "live.com",
  "live.in",
  "msn.com",
  "yahoo.com",
  "yahoo.in",
  "ymail.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "zoho.com",
  "zoho.in",
  "zohomail.in",
  "rediffmail.com",
  "fastmail.com",
  "aol.com",
  "gmx.com",
  "gmx.net",
  "byfalguni.com",
]);

interface DohDnsAnswer {
  type?: number;
  data?: string;
}

interface DohResponse {
  Status?: number;
  Answer?: DohDnsAnswer[];
}

export interface EmailGuardResult {
  valid: boolean;
  normalizedEmail: string;
  reason?: string;
  code?: "INVALID_SYNTAX" | "TYPO_DOMAIN" | "DISPOSABLE_DOMAIN" | "NO_MX_RECORD";
}

async function hasValidMxRecord(domain: string): Promise<"ok" | "no_mx" | "unknown"> {
  try {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`;
    const res = await fetch(url, {
      headers: { Accept: "application/dns-json" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return "unknown";

    const data = (await res.json()) as DohResponse;
    // Status 3 = NXDOMAIN (domain does not exist)
    if (data.Status === 3) return "no_mx";
    if (data.Status !== 0) return "unknown";

    const mxRecords = (data.Answer ?? []).filter((a) => a.type === 15 && a.data);
    if (mxRecords.length === 0) return "no_mx";

    // RFC 7505 Null MX record ("0 .") explicitly means domain accepts NO email
    const hasRoutableMx = mxRecords.some((r) => {
      const raw = (r.data ?? "").trim();
      const cleaned = raw.replace(/\.$/, "");
      return cleaned !== "0" && !/^0\s+\.?$/.test(raw);
    });
    return hasRoutableMx ? "ok" : "no_mx";
  } catch {
    // Fail-open on transient DoH timeout so legitimate users aren't blocked
    return "unknown";
  }
}

export async function validateEmailForAuth(
  rawEmail: string
): Promise<EmailGuardResult> {
  const normalizedEmail = rawEmail.trim().toLowerCase();

  if (
    !normalizedEmail ||
    normalizedEmail.length > 254 ||
    !EMAIL_SYNTAX_RE.test(normalizedEmail)
  ) {
    return {
      valid: false,
      normalizedEmail,
      code: "INVALID_SYNTAX",
      reason: "Please enter a valid email address.",
    };
  }

  const atIdx = normalizedEmail.lastIndexOf("@");
  const localPart = normalizedEmail.slice(0, atIdx);
  const domain = normalizedEmail.slice(atIdx + 1);

  if (
    localPart.length === 0 ||
    localPart.length > 64 ||
    localPart.startsWith(".") ||
    localPart.endsWith(".") ||
    localPart.includes("..")
  ) {
    return {
      valid: false,
      normalizedEmail,
      code: "INVALID_SYNTAX",
      reason: "Please enter a valid email address.",
    };
  }

  const labels = domain.split(".");
  const tld = labels[labels.length - 1] ?? "";
  const secondLevel = labels.length >= 2 ? labels[labels.length - 2] : "";

  if (tld.length < 2 || RESERVED_TLDS.has(tld)) {
    return {
      valid: false,
      normalizedEmail,
      code: "DISPOSABLE_DOMAIN",
      reason: "Please use a real personal or work email address.",
    };
  }

  // Catch misspelled provider names (e.g. gmial -> gmail)
  const fixedLabel = TYPO_LABEL_MAP[secondLevel];
  if (fixedLabel && labels.length === 2) {
    const fixedTld = TYPO_TLDS.has(tld) ? "com" : tld;
    return {
      valid: false,
      normalizedEmail,
      code: "TYPO_DOMAIN",
      reason: `Did you mean ${localPart}@${fixedLabel}.${fixedTld}? Please fix the typo in your email.`,
    };
  }

  // Catch misspelled .con / .cm / .om TLDs on major providers
  if (MAJOR_COM_PROVIDERS.has(secondLevel) && labels.length === 2 && TYPO_TLDS.has(tld)) {
    return {
      valid: false,
      normalizedEmail,
      code: "TYPO_DOMAIN",
      reason: `Did you mean ${localPart}@${secondLevel}.com? Please fix the typo in your email.`,
    };
  }

  // Block RFC-2606 test/fake and disposable inbox domains (including subdomains)
  if (labels.some((lbl) => BLOCKED_DOMAIN_LABELS.has(lbl))) {
    return {
      valid: false,
      normalizedEmail,
      code: "DISPOSABLE_DOMAIN",
      reason:
        "Temporary, disposable, or test email addresses are not allowed. Please use a real email.",
    };
  }

  // Fast-path only verified exact provider domains (non-existent combos like gmail.in still run MX check)
  if (TRUSTED_EXACT_DOMAINS.has(domain)) {
    return { valid: true, normalizedEmail };
  }

  // Live DNS MX check via Cloudflare DoH
  const mxStatus = await hasValidMxRecord(domain);
  if (mxStatus === "no_mx") {
    return {
      valid: false,
      normalizedEmail,
      code: "NO_MX_RECORD",
      reason: `"${domain}" cannot receive emails. Please enter a real email address.`,
    };
  }

  return { valid: true, normalizedEmail };
}
