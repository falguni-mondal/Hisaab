"use client";

import { useWorkspaceStore } from "@/stores/workspace-store";
import { formatCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Paise } from "@/types/hisaab";

interface PrivacyAmountProps {
  paise: Paise;
  showSign?: boolean;
  hideSymbol?: boolean;
  omitZeroPaise?: boolean;
  className?: string;
}

/**
 * Displays integer paise with active Indian/International locale and
 * smooth Privacy Blur when enabled in TopBar.
 */
export function PrivacyAmount({
  paise,
  showSign = false,
  hideSymbol = false,
  omitZeroPaise = false,
  className,
}: PrivacyAmountProps) {
  const privacyBlur = useWorkspaceStore((s) => s.privacyBlur);
  const locale = useWorkspaceStore((s) => s.locale);

  const formatted = formatCurrency(paise, {
    locale,
    showSign,
    hideSymbol,
    omitZeroPaise,
  });

  return (
    <span
      aria-label={privacyBlur ? "Hidden amount" : formatted}
      className={cn(
        "font-mono tabular-money inline-block max-w-full leading-tight transition-[filter,opacity] duration-200",
        privacyBlur && "blur-[7px] opacity-75 select-none pointer-events-none",
        className
      )}
    >
      {formatted}
    </span>
  );
}