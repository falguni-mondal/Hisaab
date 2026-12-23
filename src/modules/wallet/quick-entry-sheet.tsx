"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Sparkles } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  parseQuickEntry,
} from "@/modules/wallet/nl-parser";
import { requestMicrophonePermission } from "@/lib/hardware-permissions";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type { Paise, PaymentMode, Wallet, WalletTransaction } from "@/types/hisaab";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface QuickEntrySheetProps {
  open: boolean;
  onClose: () => void;
  wallets: Wallet[];
  defaultWalletId: string | null;
  editingTransaction?: WalletTransaction | null;
}

export function QuickEntrySheet({
  open,
  onClose,
  wallets,
  defaultWalletId,
  editingTransaction = null,
}: QuickEntrySheetProps) {
  const [nlText, setNlText] = useState("");
  const [type, setType] = useState<"expense" | "income" | "transfer">("expense");
  const [walletId, setWalletId] = useState(defaultWalletId || wallets[0]?.id || "");
  const [toWalletId, setToWalletId] = useState(wallets[1]?.id || "");
  const [amountPaise, setAmountPaise] = useState<Paise>(0);
  const [category, setCategory] = useState<string>("Food");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("upi");
  const [date, setDate] = useState(() => getLocalIsoDate());
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    setVoiceSupported(Boolean(getSpeechRecognitionCtor()));
  }, []);

  useEffect(() => {
    if (open) {
      if (editingTransaction) {
        setNlText("");
        setType(
          editingTransaction.type === "opening"
            ? "income"
            : editingTransaction.type
        );
        setWalletId(editingTransaction.walletId);
        const alt = wallets.find((w) => w.id !== editingTransaction.walletId);
        setToWalletId(editingTransaction.toWalletId || alt?.id || "");
        setAmountPaise(editingTransaction.amount);
        setCategory(editingTransaction.category || "Other");
        setPaymentMode(editingTransaction.paymentMode);
        setDate(editingTransaction.date || getLocalIsoDate());
        setNote(editingTransaction.note || "");
      } else {
        const baseWallet = defaultWalletId || wallets[0]?.id || "";
        setNlText("");
        setType("expense");
        setWalletId(baseWallet);
        const alt = wallets.find((w) => w.id !== baseWallet);
        setToWalletId(alt?.id || "");
        setAmountPaise(0);
        setCategory("Food");
        setPaymentMode("upi");
        setDate(getLocalIsoDate());
        setNote("");
      }
      setError(null);
    } else if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setListening(false);
    }
  }, [open, editingTransaction, defaultWalletId, wallets]);

  const handleNlChange = (value: string) => {
    setNlText(value);
    const parsed = parseQuickEntry(value);
    if (!parsed) return;
    setType(parsed.type);
    setAmountPaise(parsed.amountPaise);
    setCategory(parsed.category);
    setPaymentMode(parsed.paymentMode);
    setNote(parsed.note);
  };

  const toggleVoiceInput = async () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError("Voice input is not supported in this browser.");
      return;
    }

    setError(null);
    const perm = await requestMicrophonePermission();
    if (!perm.granted) {
      setError(perm.reason || "Microphone permission is required for voice entry.");
      return;
    }

    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i]?.[0]?.transcript ?? "";
      }
      if (transcript.trim()) {
        handleNlChange(transcript.trim());
      }
    };
    rec.onerror = (event) => {
      setListening(false);
      recognitionRef.current = null;
      const code = event?.error;
      if (code === "aborted") return;
      if (code === "not-allowed" || code === "service-not-allowed") {
        setError("Microphone access was denied. Enable mic permission and try again.");
      } else if (code === "no-speech") {
        setError("No speech detected. Tap the mic and speak clearly.");
      } else if (code === "audio-capture") {
        setError("No microphone was detected on this device.");
      } else {
        setError("Voice input stopped due to a speech recognition error. Try again.");
      }
    };
    rec.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      setError("Could not start voice recognition. Try again.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    if (!walletId) {
      setError("Select a wallet first.");
      return;
    }
    if (amountPaise <= 0) {
      setError("Enter an amount greater than ₹0.");
      return;
    }
    if (type === "transfer") {
      if (!toWalletId || toWalletId === walletId) {
        setError("Select a different destination wallet for transfer.");
        return;
      }
    }

    setSaving(true);
    try {
      const db = getLocalDb();
      const resolvedCategory =
        type === "transfer" ? "Inter-Wallet Transfer" : category.trim() || "Other";
      if (editingTransaction) {
        await db.walletTransactions.update(editingTransaction.id, {
          walletId,
          toWalletId: type === "transfer" ? toWalletId : null,
          type,
          amount: amountPaise,
          category: resolvedCategory,
          paymentMode,
          note: note.trim(),
          date,
          ...touchSyncMeta(),
        });
      } else {
        await db.walletTransactions.put({
          ...createSyncMeta(),
          walletId,
          toWalletId: type === "transfer" ? toWalletId : null,
          type,
          amount: amountPaise,
          category: resolvedCategory,
          paymentMode,
          note: note.trim(),
          date,
        });
      }

      setNlText("");
      setAmountPaise(0);
      setNote("");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const categories = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const modes: PaymentMode[] = ["upi", "cash", "bank", "card", "other"];

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editingTransaction ? "Edit Wallet Entry" : "New Wallet Entry"}
      description={
        editingTransaction
          ? "Update amount, category, wallet, or date. Running balance recalculates automatically."
          : "Type naturally (e.g., 180 biryani food upi) or fill fields below."
      }
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        {/* Natural-Language & Voice Quick Auto-Fill */}
        {!editingTransaction && (
        <div className="relative flex items-center gap-1.5">
          <div className="relative flex-1">
            <Sparkles className="h-4 w-4 text-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={nlText}
              onChange={(e) => handleNlChange(e.target.value)}
              placeholder={
                listening
                  ? "Listening... say e.g. '180 biryani food upi'"
                  : "Quick parse: 180 biryani food upi  or  +50000 salary bank"
              }
              className="w-full min-h-[44px] rounded-xl bg-accent/10 border border-accent/30 pl-10 pr-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          {voiceSupported && (
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={listening ? "Stop voice input" : "Voice quick-add"}
              title={listening ? "Stop listening" : "Speak entry (Voice Quick-Add)"}
              className={cn(
                "min-h-[44px] min-w-[44px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0",
                listening
                  ? "bg-expense text-white border-expense animate-pulse"
                  : "bg-canvas border-border text-accent hover:border-accent/60"
              )}
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
        )}

        {/* Type Segmented Control */}
        <div className="grid grid-cols-3 gap-1.5">
          {(["expense", "income", "transfer"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                if (t === "income") setCategory("Salary");
                if (t === "expense") setCategory("Food");
              }}
              className={cn(
                "min-h-[42px] rounded-xl border text-xs font-semibold capitalize cursor-pointer",
                type === t
                  ? t === "income"
                    ? "bg-income text-white border-income"
                    : t === "expense"
                      ? "bg-expense text-white border-expense"
                      : "bg-accent text-accent-fg border-accent"
                  : "bg-canvas text-ink-muted border-border"
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-ink-muted">Amount</span>
            <MoneyInput valuePaise={amountPaise} onChangePaise={setAmountPaise} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-ink-muted">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </label>
        </div>

        {/* Wallet / Transfer Destination */}
        <div className={cn("grid gap-3", type === "transfer" ? "grid-cols-2" : "grid-cols-1")}>
          <label className="space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              {type === "transfer" ? "From Wallet" : "Wallet"}
            </span>
            <select
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>

          {type === "transfer" && (
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">To Wallet</span>
              <select
                value={toWalletId}
                onChange={(e) => setToWalletId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                <option value="">Select destination</option>
                {wallets
                  .filter((w) => w.id !== walletId)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>

        {/* Category Picker */}
        {type !== "transfer" && (
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ink-muted">Category</span>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer",
                    category === cat
                      ? "bg-accent text-accent-fg border-accent"
                      : "bg-canvas text-ink-muted border-border"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Payment Mode */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-ink-muted">Mode</span>
          <div className="grid grid-cols-5 gap-1.5">
            {modes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMode(m)}
                className={cn(
                  "min-h-[38px] rounded-xl text-[11px] font-semibold uppercase border cursor-pointer",
                  paymentMode === m
                    ? "bg-accent text-accent-fg border-accent"
                    : "bg-canvas text-ink-muted border-border"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Note */}
        <label className="block space-y-1">
          <span className="text-xs font-medium text-ink-muted">Note</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional description..."
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
        </label>

        {error && <p className="text-xs text-expense font-medium">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold disabled:opacity-55 cursor-pointer"
        >
          {saving
            ? "Saving..."
            : editingTransaction
              ? "Update Entry"
              : "Save Entry"}
        </button>
      </form>
    </BottomSheet>
  );
}