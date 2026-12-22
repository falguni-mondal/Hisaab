"use client";

import { useState } from "react";
import { Calculator, Send } from "lucide-react";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  computeEmi,
  computeFd,
  computeGst,
  computeRd,
  computeSip,
  convertUnit,
  evaluateMathExpression,
  UNIT_GROUPS,
  type UnitCategory,
} from "@/modules/calculator/calc-engine";
import { cn } from "@/lib/utils";
import type { Paise } from "@/types/hisaab";

type FinMode = "gst" | "emi" | "invest" | "margin" | "sci";

interface FinancialModesProps {
  onSendAmount: (paise: Paise, label: string) => void;
}

export function FinancialModes({ onSendAmount }: FinancialModesProps) {
  const [mode, setMode] = useState<FinMode>("gst");

  // GST state
  const [gstAmount, setGstAmount] = useState<Paise>(100000); // ₹1,000
  const [gstRate, setGstRate] = useState<number>(18);
  const [gstMode, setGstMode] = useState<"exclusive" | "inclusive">("exclusive");

  // EMI state
  const [loanPrincipal, setLoanPrincipal] = useState<Paise>(50000000); // ₹5,00,000
  const [loanRate, setLoanRate] = useState<string>("9.5");
  const [loanMonths, setLoanMonths] = useState<string>("36");

  // SIP / FD / RD state
  const [investKind, setInvestKind] = useState<"sip" | "fd" | "rd">("sip");
  const [investAmount, setInvestAmount] = useState<Paise>(500000); // ₹5,000
  const [investRate, setInvestRate] = useState<string>("12");
  const [investYears, setInvestYears] = useState<string>("5");

  // Discount / Margin state
  const [costPaise, setCostPaise] = useState<Paise>(100000);
  const [sellOrDiscPercent, setSellOrDiscPercent] = useState<string>("15");
  const [sellingPaise, setSellingPaise] = useState<Paise>(125000);

  // Scientific & Units
  const [sciExpr, setSciExpr] = useState("sqrt(144) * 25 + sin(30 deg)");
  const [unitCat, setUnitCat] = useState<UnitCategory>("area");
  const [unitVal, setUnitVal] = useState("1");
  const [fromUnit, setFromUnit] = useState("katha_wb");
  const [toUnit, setToUnit] = useState("sqft");

  const gst = computeGst(gstAmount, gstRate, gstMode);
  const emi = computeEmi(
    loanPrincipal,
    Number.parseFloat(loanRate) || 0,
    Number.parseInt(loanMonths, 10) || 1
  );

  const investRateNum = Number.parseFloat(investRate) || 0;
  const investYearsNum = Number.parseFloat(investYears) || 1;
  const investRes =
    investKind === "sip"
      ? computeSip(investAmount, investRateNum, investYearsNum)
      : investKind === "fd"
        ? computeFd(investAmount, investRateNum, investYearsNum)
        : computeRd(investAmount, investRateNum, investYearsNum);

  const discPct = Math.max(0, Math.min(100, Number.parseFloat(sellOrDiscPercent) || 0));
  const discSavePaise = Math.round((costPaise * discPct) / 100);
  const afterDiscPaise = costPaise - discSavePaise;
  const profitPaise = sellingPaise - costPaise;
  const marginPct = sellingPaise > 0 ? (profitPaise / sellingPaise) * 100 : 0;
  const markupPct = costPaise > 0 ? (profitPaise / costPaise) * 100 : 0;

  const sciResult = evaluateMathExpression(sciExpr);
  const convertedUnit = convertUnit(
    Number.parseFloat(unitVal) || 0,
    unitCat,
    fromUnit,
    toUnit
  );

  const tabs: { id: FinMode; label: string }[] = [
    { id: "gst", label: "GST" },
    { id: "emi", label: "EMI / Loan" },
    { id: "invest", label: "SIP / FD / RD" },
    { id: "margin", label: "Discount / Margin" },
    { id: "sci", label: "Sci & Units" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <CustomDropdown
          label="Tools"
          icon={<Calculator className="h-3.5 w-3.5 text-accent" />}
          badge={tabs.length}
          items={tabs.map((t) => ({
            id: t.id,
            label: t.label,
            selected: mode === t.id,
            onSelect: () => setMode(t.id),
          }))}
        />
        <span className="text-xs font-semibold text-ink-muted">
          {tabs.find((t) => t.id === mode)?.label}
        </span>
      </div>

      {/* 1. GST MODE */}
      {mode === "gst" && (
        <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(["exclusive", "inclusive"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setGstMode(m)}
                className={cn(
                  "min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer",
                  gstMode === m
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border bg-canvas text-ink-muted"
                )}
              >
                {m === "exclusive" ? "Forward (+ Add GST)" : "Reverse (Extract GST)"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                {gstMode === "exclusive" ? "Base Amount" : "GST-Inclusive Total"}
              </span>
              <MoneyInput valuePaise={gstAmount} onChangePaise={setGstAmount} />
            </label>

            <div className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">GST Slab (%)</span>
              <div className="grid grid-cols-4 gap-1.5">
                {[5, 12, 18, 28].map((slab) => (
                  <button
                    key={slab}
                    type="button"
                    onClick={() => setGstRate(slab)}
                    className={cn(
                      "min-h-[44px] rounded-xl font-mono text-xs font-semibold border cursor-pointer",
                      gstRate === slab
                        ? "bg-accent text-accent-fg border-accent"
                        : "bg-canvas text-ink border-border"
                    )}
                  >
                    {slab}%
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-border">
            <MetricTile label="Base Value" paise={gst.basePaise} />
            <MetricTile label={`CGST (${gstRate / 2}%)`} paise={gst.cgstPaise} />
            <MetricTile label={`SGST (${gstRate / 2}%)`} paise={gst.sgstPaise} />
            <MetricTile label="Final Total" paise={gst.totalPaise} accent />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onSendAmount(gst.totalPaise, `GST (${gstRate}%) Total`)}
              className="min-h-[40px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Send Total
            </button>
          </div>
        </div>
      )}

      {/* 2. EMI MODE */}
      {mode === "emi" && (
        <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Loan Principal</span>
              <MoneyInput valuePaise={loanPrincipal} onChangePaise={setLoanPrincipal} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Interest (% / year)</span>
              <input
                type="text"
                inputMode="decimal"
                value={loanRate}
                onChange={(e) => setLoanRate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Tenure (Months)</span>
              <input
                type="text"
                inputMode="numeric"
                value={loanMonths}
                onChange={(e) => setLoanMonths(e.target.value.replace(/\D/g, ""))}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-border">
            <MetricTile label="Monthly EMI" paise={emi.emiPaise} accent />
            <MetricTile label="Total Interest" paise={emi.totalInterestPaise} />
            <MetricTile label="Total Payable" paise={emi.totalPayablePaise} />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onSendAmount(emi.emiPaise, "Monthly EMI")}
              className="min-h-[40px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Send EMI
            </button>
          </div>
        </div>
      )}

      {/* 3. SIP / FD / RD MODE */}
      {mode === "invest" && (
        <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(["sip", "fd", "rd"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setInvestKind(k)}
                className={cn(
                  "min-h-[42px] rounded-xl border text-xs font-semibold uppercase cursor-pointer",
                  investKind === k
                    ? "border-accent bg-accent/10 text-accent"
                    : "border-border bg-canvas text-ink-muted"
                )}
              >
                {k}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                {investKind === "fd" ? "Lump Sum Deposit" : "Monthly Deposit"}
              </span>
              <MoneyInput valuePaise={investAmount} onChangePaise={setInvestAmount} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Expected Return (% p.a.)</span>
              <input
                type="text"
                inputMode="decimal"
                value={investRate}
                onChange={(e) => setInvestRate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Duration (Years)</span>
              <input
                type="text"
                inputMode="decimal"
                value={investYears}
                onChange={(e) => setInvestYears(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-border">
            <MetricTile label="Invested" paise={investRes.investedPaise} />
            <MetricTile label="Est. Returns" paise={investRes.returnsPaise} />
            <MetricTile label="Maturity Value" paise={investRes.maturityPaise} accent />
          </div>
        </div>
      )}

      {/* 4. DISCOUNT & MARGIN */}
      {mode === "margin" && (
        <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">MRP / Cost Price</span>
              <MoneyInput valuePaise={costPaise} onChangePaise={setCostPaise} />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Discount (%)</span>
              <input
                type="text"
                inputMode="decimal"
                value={sellOrDiscPercent}
                onChange={(e) => setSellOrDiscPercent(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Selling Price (for Margin)</span>
              <MoneyInput valuePaise={sellingPaise} onChangePaise={setSellingPaise} />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-border">
            <MetricTile label="After Discount" paise={afterDiscPaise} accent />
            <MetricTile label="You Save" paise={discSavePaise} />
            <MetricTile label="Net Profit" paise={profitPaise} />
            <div className="rounded-xl bg-canvas border border-border p-3">
              <p className="text-[11px] text-ink-muted">Margin / Markup</p>
              <p className="font-mono text-sm font-bold text-ink mt-1">
                {marginPct.toFixed(1)}% / {markupPct.toFixed(1)}%
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 5. SCIENTIFIC & UNITS */}
      {mode === "sci" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
            <h3 className="font-display text-sm font-semibold text-ink">
              Offline Scientific Evaluator
            </h3>
            <input
              type="text"
              value={sciExpr}
              onChange={(e) => setSciExpr(e.target.value)}
              placeholder="e.g., sqrt(144) * 25 + log10(1000)"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
            />
            <div className="rounded-xl bg-canvas border border-border p-3 flex items-center justify-between">
              <span className="text-xs text-ink-muted">Result</span>
              <span className="font-mono text-lg font-bold text-accent tabular-money">
                {sciResult === null ? "Invalid expression" : sciResult.toLocaleString("en-IN", { maximumFractionDigits: 6 })}
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(UNIT_GROUPS) as UnitCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setUnitCat(cat);
                    setFromUnit(UNIT_GROUPS[cat].units[0].id);
                    setToUnit(UNIT_GROUPS[cat].units[1].id);
                  }}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer",
                    unitCat === cat
                      ? "bg-accent text-accent-fg border-accent"
                      : "bg-canvas text-ink-muted border-border"
                  )}
                >
                  {UNIT_GROUPS[cat].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={unitVal}
                onChange={(e) => setUnitVal(e.target.value)}
                className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
              <select
                value={fromUnit}
                onChange={(e) => setFromUnit(e.target.value)}
                className="min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
              >
                {UNIT_GROUPS[unitCat].units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
              <select
                value={toUnit}
                onChange={(e) => setToUnit(e.target.value)}
                className="min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
              >
                {UNIT_GROUPS[unitCat].units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-canvas border border-border p-3 flex items-center justify-between">
              <span className="text-xs text-ink-muted">Converted</span>
              <span className="font-mono text-lg font-bold text-accent tabular-money">
                {convertedUnit.toLocaleString("en-IN", { maximumFractionDigits: 4 })}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricTile({
  label,
  paise,
  accent = false,
}: {
  label: string;
  paise: Paise;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl bg-canvas border border-border p-3 min-w-0 overflow-hidden">
      <p className="text-[11px] text-ink-muted truncate">{label}</p>
      <PrivacyAmount
        paise={paise}
        className={cn(
          "text-sm font-bold mt-1 block truncate",
          accent ? "text-accent" : "text-ink"
        )}
      />
    </div>
  );
}