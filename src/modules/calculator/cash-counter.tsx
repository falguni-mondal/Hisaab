"use client";

import { useState } from "react";
import { Check, Copy, Minus, Plus, RotateCcw, Send } from "lucide-react";
import { amountToIndianWords, formatCurrency } from "@/lib/money";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import type { Paise } from "@/types/hisaab";

const DENOMINATIONS: readonly { label: string; valuePaise: Paise; kind: "note" | "coin" }[] = [
  { label: "₹500", valuePaise: 50000, kind: "note" },
  { label: "₹200", valuePaise: 20000, kind: "note" },
  { label: "₹100", valuePaise: 10000, kind: "note" },
  { label: "₹50", valuePaise: 5000, kind: "note" },
  { label: "₹20", valuePaise: 2000, kind: "note" },
  { label: "₹10", valuePaise: 1000, kind: "note" },
  { label: "₹20 Coin", valuePaise: 2000, kind: "coin" },
  { label: "₹10 Coin", valuePaise: 1000, kind: "coin" },
  { label: "₹5 Coin", valuePaise: 500, kind: "coin" },
  { label: "₹2 Coin", valuePaise: 200, kind: "coin" },
  { label: "₹1 Coin", valuePaise: 100, kind: "coin" },
];

interface CashCounterProps {
  onSendAmount: (paise: Paise, label: string) => void;
}

export function CashCounter({ onSendAmount }: CashCounterProps) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const setCount = (key: string, next: number) => {
    const safe = Math.max(0, Math.min(99_999, Math.trunc(next || 0)));
    setCounts((prev) => ({ ...prev, [key]: safe }));
  };

  let totalPaise: Paise = 0;
  let totalNotes = 0;
  let totalCoins = 0;

  for (const d of DENOMINATIONS) {
    const c = counts[d.label] || 0;
    totalPaise += c * d.valuePaise;
    if (d.kind === "note") totalNotes += c;
    else totalCoins += c;
  }

  const copySummary = async () => {
    const rows = DENOMINATIONS.filter((d) => (counts[d.label] || 0) > 0).map(
      (d) =>
        `${d.label} × ${counts[d.label]} = ${formatCurrency(
          counts[d.label] * d.valuePaise
        )}`
    );
    const text = [
      "Hisaab Cash Tally",
      ...rows,
      `Total: ${formatCurrency(totalPaise)} (${totalNotes} notes, ${totalCoins} coins)`,
      amountToIndianWords(totalPaise),
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopyError(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError("Clipboard permission denied.");
    }
  };

  return (
    <div className="space-y-4">
      {/* Sticky Tally Banner */}
      <div className="rounded-2xl bg-surface border border-border p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-ink-muted">
              Cash Grand Total ({totalNotes} notes · {totalCoins} coins)
            </p>
            <PrivacyAmount
              paise={totalPaise}
              className="text-2xl font-bold text-accent mt-0.5"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCounts({})}
              className="min-h-[40px] px-3 rounded-xl border border-border bg-canvas text-xs font-medium text-ink-muted hover:text-expense flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              disabled={totalPaise === 0}
              title={totalPaise === 0 ? "Enter at least 1 note or coin count first" : "Copy cash tally"}
              onClick={() => void copySummary()}
              className="min-h-[40px] px-3 rounded-xl border border-border bg-canvas text-xs font-medium text-ink flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-income" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <button
              type="button"
              disabled={totalPaise === 0}
              title={totalPaise === 0 ? "Enter at least 1 note or coin count first" : "Send total to Wallet"}
              onClick={() => onSendAmount(totalPaise, "Cash Denomination Tally")}
              className="min-h-[40px] px-3.5 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </div>
        </div>
        <p className="text-xs text-ink-muted">
          {totalPaise === 0
            ? "Enter note or coin counts below to copy or send the tally."
            : amountToIndianWords(totalPaise)}
        </p>
        {copyError && (
          <p className="text-xs font-medium text-expense">{copyError}</p>
        )}
      </div>

      {/* Denomination Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {DENOMINATIONS.map((d) => {
          const count = counts[d.label] || 0;
          const subtotal = count * d.valuePaise;
          return (
            <div
              key={d.label}
              className="rounded-2xl bg-surface border border-border p-3 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-mono text-sm font-bold text-ink">
                  {d.label}
                </div>
                <PrivacyAmount
                  paise={subtotal}
                  className="text-xs text-ink-muted"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCount(d.label, count - 1)}
                  aria-label={`Decrease ${d.label}`}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-canvas border border-border flex items-center justify-center text-ink cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={count === 0 ? "" : String(count)}
                  onChange={(e) =>
                    setCount(d.label, Number.parseInt(e.target.value.replace(/\D/g, ""), 10))
                  }
                  placeholder="0"
                  className="w-14 min-h-[40px] rounded-xl bg-canvas border border-border text-center font-mono text-sm tabular-money text-ink"
                />
                <button
                  type="button"
                  onClick={() => setCount(d.label, count + 1)}
                  aria-label={`Increase ${d.label}`}
                  className="min-h-[40px] min-w-[40px] rounded-xl bg-canvas border border-border flex items-center justify-center text-ink cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}