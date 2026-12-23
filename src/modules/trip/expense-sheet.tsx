"use client";

import { useEffect, useMemo, useState } from "react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import {
  splitPaiseByWeights,
  splitPaiseEvenly,
  sumPaise,
} from "@/lib/money";
import { TRIP_CATEGORIES } from "@/modules/trip/settlement-engine";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type {
  Paise,
  SplitMethod,
  Trip,
  TripExpense,
  TripExpenseShare,
  TripMember,
} from "@/types/hisaab";

interface ExpenseSheetProps {
  open: boolean;
  onClose: () => void;
  trip: Trip;
  members: readonly TripMember[];
  editingExpense: TripExpense | null;
}

export function ExpenseSheet({
  open,
  onClose,
  trip,
  members,
  editingExpense,
}: ExpenseSheetProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TripExpense["category"]>("food");
  const [totalAmount, setTotalAmount] = useState<Paise>(0);
  const [date, setDate] = useState(() => getLocalIsoDate());
  const [note, setNote] = useState("");

  // Payer Mode
  const [payerMode, setPayerMode] = useState<"single" | "multi" | "kitty">(
    "single"
  );
  const [singlePayerId, setSinglePayerId] = useState<string>("");
  const [multiPayers, setMultiPayers] = useState<Record<string, Paise>>({});

  // Split Mode
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [exactShares, setExactShares] = useState<Record<string, Paise>>({});
  const [weights, setWeights] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!open) return;

    const allIds = members.map((m) => m.id);

    if (editingExpense) {
      setTitle(editingExpense.title);
      setCategory(editingExpense.category);
      setTotalAmount(editingExpense.totalAmount);
      setDate(editingExpense.date);
      setNote(editingExpense.note);

      if (editingExpense.paidFromKitty) {
        setPayerMode("kitty");
        setSinglePayerId(allIds[0] ?? "");
        setMultiPayers({});
      } else if (editingExpense.payers.length > 1) {
        setPayerMode("multi");
        setSinglePayerId(editingExpense.payers[0]?.memberId ?? allIds[0] ?? "");
        const map: Record<string, Paise> = {};
        for (const p of editingExpense.payers) map[p.memberId] = p.amount;
        setMultiPayers(map);
      } else {
        setPayerMode("single");
        setSinglePayerId(editingExpense.payers[0]?.memberId ?? allIds[0] ?? "");
        setMultiPayers({});
      }

      setSplitMethod(editingExpense.splitMethod);
      setIncludedIds(editingExpense.shares.map((s) => s.memberId));
      const ex: Record<string, Paise> = {};
      const wt: Record<string, number> = {};
      for (const s of editingExpense.shares) {
        ex[s.memberId] = s.amount;
        if (s.weight !== undefined) wt[s.memberId] = s.weight;
      }
      setExactShares(ex);
      setWeights(wt);
    } else {
      setTitle("");
      setCategory("food");
      setTotalAmount(0);
      setDate(getLocalIsoDate());
      setNote("");
      setPayerMode(trip.kittyEnabled ? "kitty" : "single");
      setSinglePayerId(allIds[0] ?? "");
      setMultiPayers({});
      setSplitMethod("equal");
      setIncludedIds(allIds);
      setExactShares({});
      const defaultWeights: Record<string, number> = {};
      for (const id of allIds) defaultWeights[id] = 1;
      setWeights(defaultWeights);
    }
  }, [open, editingExpense, members, trip.kittyEnabled]);

  // Preserve any former (deleted) members still referenced by an expense being edited
  const effectiveMembers = useMemo(() => {
    const list: { id: string; name: string }[] = members.map((m) => ({
      id: m.id,
      name: m.name,
    }));
    if (!editingExpense) return list;
    const seen = new Set(list.map((m) => m.id));
    const referencedIds = [
      ...editingExpense.payers.map((p) => p.memberId),
      ...editingExpense.shares.map((s) => s.memberId),
    ];
    let formerIdx = 0;
    for (const id of referencedIds) {
      if (!seen.has(id)) {
        seen.add(id);
        formerIdx += 1;
        list.push({
          id,
          name: formerIdx === 1 ? "Former Member" : `Former Member #${formerIdx}`,
        });
      }
    }
    return list;
  }, [members, editingExpense]);

  // Compute preview shares in exact integer paise
  const computedShares: TripExpenseShare[] = useMemo(() => {
    if (totalAmount <= 0 || effectiveMembers.length === 0) return [];

    if (splitMethod === "equal") {
      const ids = includedIds.filter((id) =>
        effectiveMembers.some((m) => m.id === id)
      );
      if (ids.length === 0) return [];
      const split = splitPaiseEvenly(totalAmount, ids.length);
      return ids.map((memberId, idx) => ({ memberId, amount: split[idx] }));
    }

    if (splitMethod === "exact") {
      return effectiveMembers
        .map((m) => ({ memberId: m.id, amount: exactShares[m.id] ?? 0 }))
        .filter((s) => s.amount > 0);
    }

    // percentage or shares -> Largest Remainder Hamilton method (zero 1-paise loss)
    const active = effectiveMembers
      .map((m) => ({
        memberId: m.id,
        weight: Math.max(0, Number(weights[m.id] ?? 0)),
      }))
      .filter((w) => w.weight > 0);

    if (active.length === 0) return [];
    const split = splitPaiseByWeights(
      totalAmount,
      active.map((a) => a.weight)
    );
    return active.map((a, idx) => ({
      memberId: a.memberId,
      amount: split[idx],
      weight: a.weight,
    }));
  }, [totalAmount, effectiveMembers, splitMethod, includedIds, exactShares, weights]);

  const sharesSum = useMemo(
    () => sumPaise(computedShares.map((s) => s.amount)),
    [computedShares]
  );
  const exactDiff = totalAmount - sharesSum;

  const pctSum = useMemo(() => {
    if (splitMethod !== "percentage") return 100;
    return effectiveMembers.reduce(
      (acc, m) => acc + Math.max(0, Number(weights[m.id] ?? 0)),
      0
    );
  }, [splitMethod, effectiveMembers, weights]);

  const multiPayerSum = useMemo(
    () => sumPaise(effectiveMembers.map((m) => multiPayers[m.id] ?? 0)),
    [effectiveMembers, multiPayers]
  );
  const multiPayerDiff = totalAmount - multiPayerSum;

  const saveDisabledReason = useMemo(() => {
    if (title.trim().length === 0) return "Enter an expense title above.";
    if (totalAmount <= 0) return "Enter a total amount greater than ₹0.";
    if (payerMode === "single" && !singlePayerId) {
      return "Select who paid for this expense.";
    }
    if (payerMode === "multi" && multiPayerDiff !== 0) {
      return "Multi-payer amounts must add up to the total amount.";
    }
    if (computedShares.length === 0) {
      return "Select at least 1 traveler to split with.";
    }
    if (splitMethod === "percentage" && Math.abs(pctSum - 100) >= 0.01) {
      return "Split percentages must add up to 100%.";
    }
    if (sharesSum !== totalAmount) {
      return "Split amounts must add up to the total amount.";
    }
    return null;
  }, [
    title,
    totalAmount,
    payerMode,
    singlePayerId,
    multiPayerDiff,
    computedShares.length,
    splitMethod,
    pctSum,
    sharesSum,
  ]);

  const canSave = saveDisabledReason === null;

  const toggleIncluded = (id: string) => {
    setIncludedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;

    const payers =
      payerMode === "kitty"
        ? []
        : payerMode === "single"
          ? [{ memberId: singlePayerId, amount: totalAmount }]
          : effectiveMembers
              .map((m) => ({ memberId: m.id, amount: multiPayers[m.id] ?? 0 }))
              .filter((p) => p.amount > 0);

    const db = getLocalDb();

    if (editingExpense) {
      await db.tripExpenses.update(editingExpense.id, {
        title: title.trim(),
        category,
        totalAmount,
        paidFromKitty: payerMode === "kitty",
        payers,
        splitMethod,
        shares: computedShares,
        date,
        note: note.trim(),
        ...touchSyncMeta(),
      });
    } else {
      const record: TripExpense = {
        ...createSyncMeta(),
        tripId: trip.id,
        title: title.trim(),
        category,
        totalAmount,
        paidFromKitty: payerMode === "kitty",
        payers,
        splitMethod,
        shares: computedShares,
        date,
        note: note.trim(),
      };
      await db.tripExpenses.add(record);
    }

    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editingExpense ? "Edit Trip Expense" : "Add Trip Expense"}
      description={`${trip.title} · Zero-paise-loss split engine`}
      className="md:max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Expense Title *
            </span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Homestay Dinner"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Total Amount *
            </span>
            <MoneyInput
              valuePaise={totalAmount}
              onChangePaise={setTotalAmount}
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Category</span>
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as TripExpense["category"])
              }
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            >
              {TRIP_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
            />
          </label>
        </div>

        {/* Paid By Section */}
        <div className="space-y-2 rounded-2xl bg-canvas border border-border p-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-ink">Paid By</span>
            <div className="inline-flex rounded-xl bg-surface border border-border p-0.5 text-[11px] font-semibold">
              {trip.kittyEnabled && (
                <button
                  type="button"
                  onClick={() => setPayerMode("kitty")}
                  className={cn(
                    "min-h-[32px] px-2.5 rounded-lg cursor-pointer",
                    payerMode === "kitty"
                      ? "bg-accent text-white"
                      : "text-ink-muted"
                  )}
                >
                  Kitty Pool
                </button>
              )}
              <button
                type="button"
                onClick={() => setPayerMode("single")}
                className={cn(
                  "min-h-[32px] px-2.5 rounded-lg cursor-pointer",
                  payerMode === "single"
                    ? "bg-accent text-white"
                    : "text-ink-muted"
                )}
              >
                1 Person
              </button>
              <button
                type="button"
                onClick={() => setPayerMode("multi")}
                className={cn(
                  "min-h-[32px] px-2.5 rounded-lg cursor-pointer",
                  payerMode === "multi"
                    ? "bg-accent text-white"
                    : "text-ink-muted"
                )}
              >
                Multi-Payer
              </button>
            </div>
          </div>

          {payerMode === "kitty" ? (
            <p className="text-xs text-ink-muted">
              Deducted directly from the shared Trip Kitty Pool.
            </p>
          ) : payerMode === "single" ? (
            <select
              value={singlePayerId}
              onChange={(e) => setSinglePayerId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl bg-surface border border-border px-3 text-sm text-ink"
            >
              {effectiveMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <div className="space-y-2">
              {effectiveMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="text-xs font-medium text-ink truncate">
                    {m.name}
                  </span>
                  <MoneyInput
                    valuePaise={multiPayers[m.id] ?? 0}
                    onChangePaise={(val) =>
                      setMultiPayers((prev) => ({ ...prev, [m.id]: val }))
                    }
                    className="w-36"
                  />
                </div>
              ))}
              {multiPayerDiff !== 0 && (
                <p className="text-xs font-semibold text-expense">
                  Remaining payer balance:{" "}
                  <PrivacyAmount paise={multiPayerDiff} />
                </p>
              )}
            </div>
          )}
        </div>

        {/* Split Method Section */}
        <div className="space-y-2.5 rounded-2xl bg-canvas border border-border p-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-ink">Split Method</span>
            <div className="inline-flex rounded-xl bg-surface border border-border p-0.5 text-[11px] font-semibold">
              {(["equal", "exact", "percentage", "shares"] as const).map(
                (method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => {
                      setSplitMethod(method);
                      if (method === "percentage" && effectiveMembers.length > 0) {
                        const evenPct =
                          Math.round((100 / effectiveMembers.length) * 100) / 100;
                        const next: Record<string, number> = {};
                        effectiveMembers.forEach((m, idx) => {
                          next[m.id] =
                            idx === effectiveMembers.length - 1
                              ? Math.round(
                                  (100 - evenPct * (effectiveMembers.length - 1)) * 100
                                ) / 100
                              : evenPct;
                        });
                        setWeights(next);
                      } else if (method === "shares") {
                        const next: Record<string, number> = {};
                        effectiveMembers.forEach((m) => (next[m.id] = 1));
                        setWeights(next);
                      }
                    }}
                    className={cn(
                      "min-h-[32px] px-2.5 rounded-lg capitalize cursor-pointer",
                      splitMethod === method
                        ? "bg-accent text-white"
                        : "text-ink-muted"
                    )}
                  >
                    {method}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="space-y-2">
            {effectiveMembers.map((m) => {
              const preview = computedShares.find((s) => s.memberId === m.id);
              const isChecked = includedIds.includes(m.id);

              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-surface border border-border/70 px-3 py-2"
                >
                  {splitMethod === "equal" ? (
                    <label className="flex items-center gap-2.5 flex-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleIncluded(m.id)}
                        className="h-4 w-4 accent-accent rounded"
                      />
                      <span className="text-xs font-medium text-ink">
                        {m.name}
                      </span>
                    </label>
                  ) : (
                    <span className="text-xs font-medium text-ink flex-1 truncate">
                      {m.name}
                    </span>
                  )}

                  {splitMethod === "exact" && (
                    <MoneyInput
                      valuePaise={exactShares[m.id] ?? 0}
                      onChangePaise={(val) =>
                        setExactShares((prev) => ({ ...prev, [m.id]: val }))
                      }
                      className="w-32"
                    />
                  )}

                  {(splitMethod === "percentage" || splitMethod === "shares") && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={weights[m.id] ?? 0}
                        onChange={(e) =>
                          setWeights((prev) => ({
                            ...prev,
                            [m.id]: Number.parseFloat(e.target.value) || 0,
                          }))
                        }
                        className="w-20 min-h-[38px] rounded-lg bg-canvas border border-border px-2 text-right font-mono text-xs text-ink"
                      />
                      <span className="text-[11px] text-ink-muted w-6">
                        {splitMethod === "percentage" ? "%" : "sh"}
                      </span>
                    </div>
                  )}

                  <span className="font-mono text-xs font-semibold text-ink w-24 text-right">
                    <PrivacyAmount paise={preview?.amount ?? 0} />
                  </span>
                </div>
              );
            })}
          </div>

          {splitMethod === "exact" && exactDiff !== 0 && (
            <p className="text-xs font-semibold text-expense">
              Unassigned split: <PrivacyAmount paise={exactDiff} />
            </p>
          )}
          {splitMethod === "percentage" && Math.abs(pctSum - 100) >= 0.01 && (
            <p className="text-xs font-semibold text-expense">
              Percentages sum to {pctSum.toFixed(2)}% (must equal 100%)
            </p>
          )}
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-ink-muted">Note</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional bill note"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
          />
        </label>

        {saveDisabledReason && (
          <p className="text-xs text-ink-muted">{saveDisabledReason}</p>
        )}

        <button
          type="submit"
          disabled={!canSave}
          className="w-full min-h-[46px] rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {editingExpense ? "Update Expense" : "Save Expense"}
        </button>
      </form>
    </BottomSheet>
  );
}