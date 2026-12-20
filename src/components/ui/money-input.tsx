"use client";

import { useEffect, useState } from "react";
import { paiseToRupees, rupeesToPaise } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { Paise } from "@/types/hisaab";

interface MoneyInputProps {
  valuePaise: Paise;
  onChangePaise: (paise: Paise) => void;
  id?: string;
  placeholder?: string;
  allowNegative?: boolean;
  disabled?: boolean;
  className?: string;
  autoFocus?: boolean;
}

/**
 * Thumb-friendly decimal currency input (`inputMode="decimal"`, 44px+ tap target).
 * Emits exact integer paise while preserving natural decimal typing.
 */
export function MoneyInput({
  valuePaise,
  onChangePaise,
  id,
  placeholder = "0.00",
  allowNegative = false,
  disabled = false,
  className,
  autoFocus = false,
}: MoneyInputProps) {
  const [text, setText] = useState<string>(() =>
    valuePaise === 0 ? "" : String(paiseToRupees(valuePaise))
  );
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(valuePaise === 0 ? "" : paiseToRupees(valuePaise).toFixed(2));
    }
  }, [valuePaise, focused]);

  const handleChange = (raw: string) => {
    const pattern = allowNegative ? /^-?\d*\.?\d{0,2}$/ : /^\d*\.?\d{0,2}$/;
    const stripped = raw.replace(/[₹,\s]/g, "");
    if (!pattern.test(stripped)) return;

    setText(stripped);
    if (stripped === "" || stripped === "-" || stripped === ".") {
      onChangePaise(0);
      return;
    }
    onChangePaise(rupeesToPaise(stripped));
  };

  return (
    <div className={cn("relative flex items-center", className)}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 font-mono text-sm font-semibold text-ink-muted"
      >
        ₹
      </span>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        value={text}
        onFocus={() => {
          setFocused(true);
          if (valuePaise !== 0) {
            const num = paiseToRupees(valuePaise);
            setText(Number.isInteger(num) ? String(num) : String(num));
          }
        }}
        onBlur={() => {
          setFocused(false);
          setText(valuePaise === 0 ? "" : paiseToRupees(valuePaise).toFixed(2));
        }}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-[44px] rounded-xl bg-canvas border border-border pl-8 pr-3.5 font-mono text-sm tabular-money text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2 focus:ring-accent/40 disabled:opacity-50"
      />
    </div>
  );
}