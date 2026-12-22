/**
 * Lightweight Resend HTTP transactional email sender for Hisaab.
 * Uses native `fetch` (zero Node-only dependencies) so it works identically
 * on Cloudflare Workers and local Next.js dev.
 */

export type HisaabOtpType =
  | "sign-in"
  | "email-verification"
  | "forget-password"
  | "change-email";

interface SendOtpParams {
  to: string;
  otp: string;
  type: HisaabOtpType;
}

function getEmailCopy(type: HisaabOtpType, otp: string) {
  switch (type) {
    case "forget-password":
      return {
        subject: `${otp} is your Hisaab password reset code`,
        heading: "Reset your Hisaab password",
        intro:
          "Use this 6-digit code to reset your Hisaab password. It expires in 10 minutes.",
      };
    case "sign-in":
      return {
        subject: `${otp} is your Hisaab sign-in code`,
        heading: "Sign in to Hisaab",
        intro:
          "Use this 6-digit code to finish signing in to your Hisaab cloud sync account. It expires in 10 minutes.",
      };
    case "change-email":
      return {
        subject: `${otp} is your Hisaab email change code`,
        heading: "Confirm your new email",
        intro:
          "Enter this 6-digit code in Hisaab to confirm your email address update. It expires in 10 minutes.",
      };
    case "email-verification":
    default:
      return {
        subject: `${otp} is your Hisaab verification code`,
        heading: "Verify your email for Hisaab",
        intro:
          "Enter this 6-digit verification code in Hisaab to activate multi-device cloud sync. It expires in 10 minutes.",
      };
  }
}

import { getCloudflareContext } from "@opennextjs/cloudflare";

function readEmailEnv(key: string): string | undefined {
  const fromProcess = process.env[key]?.trim();
  if (fromProcess) return fromProcess;
  try {
    const cfEnv = getCloudflareContext().env as
      | Record<string, unknown>
      | undefined;
    const raw = cfEnv?.[key];
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  } catch {
    // Not in Cloudflare context
  }
  return undefined;
}

export async function sendHisaabOtpEmail({
  to,
  otp,
  type,
}: SendOtpParams): Promise<void> {
  const apiKey = readEmailEnv("RESEND_API_KEY");
  const from = readEmailEnv("EMAIL_FROM") || "Hisaab <noreply@byfalguni.com>";

  if (!apiKey) {
    throw new Error(
      "RESEND_API_KEY is not configured. Add it to your environment secrets to send verification codes."
    );
  }

  const copy = getEmailCopy(type, otp);
  const spacedOtp = otp.split("").join(" ");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px 16px 28px;border-bottom:1px solid #f1f5f9;">
          <span style="display:inline-block;padding:6px 10px;border-radius:10px;background:#0f766e;color:#ffffff;font-weight:700;font-size:13px;letter-spacing:0.02em;">Hisaab</span>
        </td>
      </tr>
      <tr>
        <td style="padding:24px 28px;">
          <h1 style="margin:0 0 10px 0;font-size:20px;line-height:1.3;color:#0f172a;">${copy.heading}</h1>
          <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#475569;">${copy.intro}</p>
          <div style="margin:0 0 22px 0;padding:18px 20px;border-radius:14px;background:#f8fafc;border:1px solid #e2e8f0;text-align:center;">
            <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:30px;font-weight:800;letter-spacing:0.22em;color:#0f766e;">${otp}</span>
          </div>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
            If you didn&rsquo;t request this code, you can safely ignore this email. Never share this code with anyone.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 28px;background:#f8fafc;border-top:1px solid #f1f5f9;font-size:11px;color:#94a3b8;">
          Hisaab · Smart Financial &amp; Calculation Suite · hisaab.byfalguni.com
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = `${copy.heading}\n\n${copy.intro}\n\nYour code: ${spacedOtp} (${otp})\n\nIf you didn't request this code, you can safely ignore this email.\n— Hisaab (https://hisaab.byfalguni.com)`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: copy.subject,
      html,
      text,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    console.error("[sendHisaabOtpEmail] Resend API error:", response.status, errText);
    throw new Error(
      "Could not send verification email right now. Please check your email address and try again."
    );
  }
}
