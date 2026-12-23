import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Returns local calendar date as YYYY-MM-DD (avoids UTC midnight drift in IST +05:30). */
export function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Returns local calendar month as YYYY-MM. */
export function getLocalMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Formats an ISO date string (`YYYY-MM-DD`), epoch ms, or Date as `DD/MM/YYYY`.
 * Parses `YYYY-MM-DD` directly without timezone shifts.
 */
export function formatDisplayDate(
  input: string | number | Date | null | undefined
): string {
  if (input === null || input === undefined || input === "") return "";
  if (typeof input === "string") {
    const trimmed = input.trim();
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoMatch) {
      return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return trimmed;
    const d = String(parsed.getDate()).padStart(2, "0");
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    return `${d}/${m}/${parsed.getFullYear()}`;
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${d}/${m}/${date.getFullYear()}`;
}

/** Formats epoch ms or Date strictly in 12-hour `hh:mm AM/PM` format. */
export function formatDisplayTime(input: number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  const rawHours = date.getHours();
  const period = rawHours >= 12 ? "PM" : "AM";
  const hours12 = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const hh = String(hours12).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm} ${period}`;
}

/** Formats epoch ms or Date as `DD/MM/YYYY, hh:mm AM/PM` (12-hour clock). */
export function formatDisplayDateTime(input: number | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  return `${formatDisplayDate(date)}, ${formatDisplayTime(date)}`;
}
