"use client";

import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Check, Delete, Plus, RotateCcw, Send, Trash2 } from "lucide-react";
import { gsap } from "gsap";
import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import { amountToIndianWords, sumPaise } from "@/lib/money";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { evaluateExpressionToPaise } from "@/modules/calculator/calc-engine";
import type { CalcTapeLine, Paise } from "@/types/hisaab";

const DEFAULT_TAPE_ID = "default-live-paper-tape";

interface PaperTapeProps {
  onSendAmount: (paise: Paise, label: string) => void;
}

export function PaperTape({ onSendAmount }: PaperTapeProps) {
  const liveTape = useLiveQuery(
    () => getLocalDb().calcTapes.get(DEFAULT_TAPE_ID),
    []
  );
  const lines: CalcTapeLine[] =
    liveTape && liveTape.deletedAt === null ? liveTape.lines : [];

  const [label, setLabel] = useState("");
  const [expr, setExpr] = useState("");
  const [exprError, setExprError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editExpr, setEditExpr] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const tapeScrollRef = useRef<HTMLDivElement | null>(null);

  const persistLines = async (nextLines: CalcTapeLine[]) => {
    const db = getLocalDb();
    const existing = await db.calcTapes.get(DEFAULT_TAPE_ID);
    if (existing) {
      await db.calcTapes.update(DEFAULT_TAPE_ID, {
        lines: nextLines,
        deletedAt: null,
        ...touchSyncMeta(),
      });
    } else {
      await db.calcTapes.put({
        ...createSyncMeta(),
        id: DEFAULT_TAPE_ID,
        title: "Live Paper Tape",
        lines: nextLines,
      });
    }
  };

  const updateLines = (nextLines: CalcTapeLine[]) => {
    void persistLines(nextLines);
  };

  const livePreviewPaise = evaluateExpressionToPaise(expr);
  const grandTotalPaise = sumPaise(lines.map((l) => l.resultPaise));

  const animateKey = (el: HTMLButtonElement | null) => {
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(
      el,
      { scale: 0.92 },
      { scale: 1, duration: 0.22, ease: "back.out(2)" }
    );
  };

  const handleAddLine = () => {
    if (!expr.trim()) {
      setExprError("Enter a number or expression first.");
      return;
    }
    const result = evaluateExpressionToPaise(expr);
    if (result === null) {
      setExprError("Invalid expression — check operators, decimals, or parentheses.");
      return;
    }
    setExprError(null);

    const nextLine: CalcTapeLine = {
      id: crypto.randomUUID(),
      label: label.trim() || `Item ${lines.length + 1}`,
      expression: expr.trim(),
      resultPaise: result,
    };

    const next = [...lines, nextLine];
    updateLines(next);
    setLabel("");
    setExpr("");

    requestAnimationFrame(() => {
      if (tapeScrollRef.current) {
        tapeScrollRef.current.scrollTop = tapeScrollRef.current.scrollHeight;
      }
    });
  };

  const startEdit = (line: CalcTapeLine) => {
    setEditingId(line.id);
    setEditLabel(line.label);
    setEditExpr(line.expression);
    setEditError(null);
  };

  const commitEdit = (id: string) => {
    const result = evaluateExpressionToPaise(editExpr);
    if (result === null) {
      setEditError("Invalid expression — check operators or parentheses.");
      return;
    }
    setEditError(null);

    const next = lines.map((line) =>
      line.id === id
        ? {
            ...line,
            label: editLabel.trim() || line.label,
            expression: editExpr.trim(),
            resultPaise: result,
          }
        : line
    );
    updateLines(next);
    setEditingId(null);
  };

  const deleteLine = (id: string) => {
    updateLines(lines.filter((l) => l.id !== id));
    if (editingId === id) setEditingId(null);
  };

  const pressKey = (key: string, e: React.MouseEvent<HTMLButtonElement>) => {
    animateKey(e.currentTarget);
    if (key === "AC") {
      setExpr("");
      setExprError(null);
      return;
    }
    if (key === "DEL") {
      setExpr((prev) => prev.slice(0, -1));
      setExprError(null);
      return;
    }
    if (key === "=") {
      handleAddLine();
      return;
    }
    setExpr((prev) => prev + key);
    if (exprError) setExprError(null);
  };

  const keypad = [
    ["AC", "(", ")", "÷"],
    ["7", "8", "9", "×"],
    ["4", "5", "6", "−"],
    ["1", "2", "3", "+"],
    ["00", "0", ".", "="],
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Editable Live Paper Tape */}
      <div className="lg:col-span-7 rounded-2xl bg-surface border border-border flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-ink">
              Editable Paper Tape
            </h2>
            <p className="text-[11px] text-ink-muted">
              Tap any line to edit — grand total cascades live
            </p>
          </div>
          {lines.length > 0 && (
            <button
              type="button"
              onClick={() => updateLines([])}
              className="min-h-[36px] px-2.5 rounded-lg text-xs text-ink-muted hover:text-expense hover:bg-canvas flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {/* Scrollable Tape (protected from Lenis) */}
        <div
          ref={tapeScrollRef}
          data-lenis-prevent=""
          className="flex-1 min-h-[220px] max-h-[360px] overflow-y-auto overscroll-contain divide-y divide-border/60"
        >
          {lines.length === 0 ? (
            <div className="h-full min-h-[200px] flex flex-col items-center justify-center p-6 text-center text-xs text-ink-muted">
              <p className="font-medium text-ink">Tape is empty</p>
              <p className="mt-1">
                Try labeling <span className="font-mono">Tiles</span> with{" "}
                <span className="font-mono">12 × 450</span> and press{" "}
                <span className="font-mono">=</span>
              </p>
            </div>
          ) : (
            lines.map((line, idx) => {
              const isEditing = editingId === line.id;
              return (
                <div
                  key={line.id}
                  className="px-4 py-2.5 hover:bg-canvas/60 transition-colors"
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                          placeholder="Label"
                          className="min-h-[40px] rounded-lg bg-canvas border border-border px-2.5 text-xs text-ink"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={editExpr}
                          onChange={(e) => {
                            setEditExpr(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitEdit(line.id);
                          }}
                          placeholder="Expression"
                          className="min-h-[40px] rounded-lg bg-canvas border border-border px-2.5 font-mono text-xs text-ink"
                        />
                      </div>
                      {editError && (
                        <p className="text-[11px] font-medium text-expense">{editError}</p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(null);
                            setEditError(null);
                          }}
                          className="min-h-[36px] px-3 rounded-lg text-xs text-ink-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => commitEdit(line.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Update
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => startEdit(line)}
                        className="flex-1 text-left min-w-0 cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-ink-muted">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-ink truncate">
                            {line.label}
                          </span>
                        </div>
                        <p className="font-mono text-xs text-ink-muted truncate mt-0.5">
                          {line.expression}
                        </p>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        <PrivacyAmount
                          paise={line.resultPaise}
                          className="text-sm font-semibold text-ink"
                        />
                        <button
                          type="button"
                          onClick={() => deleteLine(line.id)}
                          aria-label={`Delete ${line.label}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-expense hover:bg-canvas cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Grand Total Footer */}
        <div className="p-4 bg-canvas/70 border-t border-border space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              Grand Total ({lines.length} {lines.length === 1 ? "line" : "lines"})
            </span>
            <PrivacyAmount
              paise={grandTotalPaise}
              className="text-xl font-bold text-accent"
            />
          </div>
          {grandTotalPaise !== 0 && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-ink-muted line-clamp-1">
                {amountToIndianWords(grandTotalPaise)}
              </p>
              {grandTotalPaise > 0 && (
                <button
                  type="button"
                  onClick={() => onSendAmount(grandTotalPaise, "Calculator Tape Total")}
                  className="shrink-0 min-h-[36px] px-3 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Keypad & Entry Composer */}
      <div className="lg:col-span-5 rounded-2xl bg-surface border border-border p-4 space-y-3">
        <input
          type="text"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Optional line label (e.g., Tiles, Paint)"
          className="w-full min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:ring-2 focus:ring-accent/40"
        />

        <div className="rounded-xl bg-canvas border border-border p-3 space-y-1">
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={expr}
              onChange={(e) => {
                setExpr(e.target.value);
                if (exprError) setExprError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddLine();
              }}
              placeholder="0"
              className="w-full bg-transparent font-mono text-xl font-semibold text-right text-ink focus:outline-none tabular-money"
            />
            <button
              type="button"
              onClick={(e) => pressKey("DEL", e)}
              aria-label="Backspace"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
            >
              <Delete className="h-4 w-4" />
            </button>
          </div>
          <div className="text-right text-xs text-ink-muted min-h-[1rem]">
            {exprError ? (
              <span className="text-[11px] font-medium text-expense">{exprError}</span>
            ) : livePreviewPaise !== null && expr.trim() !== "" ? (
              <PrivacyAmount paise={livePreviewPaise} />
            ) : (
              <span>&nbsp;</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {keypad.flat().map((key) => {
            const isOp = ["÷", "×", "−", "+"].includes(key);
            const isEq = key === "=";
            const isAc = key === "AC";
            return (
              <button
                key={key}
                type="button"
                onClick={(e) => pressKey(key, e)}
                className={`min-h-[50px] rounded-xl font-mono text-base font-semibold transition-colors cursor-pointer select-none ${
                  isEq
                    ? "bg-accent text-accent-fg shadow-xs"
                    : isAc
                      ? "bg-expense/10 text-expense border border-expense/20"
                      : isOp
                        ? "bg-accent/10 text-accent border border-accent/20"
                        : "bg-canvas text-ink border border-border hover:border-accent/40"
                }`}
              >
                {isEq ? (
                  <span className="inline-flex items-center gap-1">
                    <Plus className="h-4 w-4" /> Tape
                  </span>
                ) : (
                  key
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}