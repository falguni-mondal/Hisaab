"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookOpen,
  Calculator,
  CornerDownLeft,
  Eye,
  EyeOff,
  FileText,
  HandCoins,
  Moon,
  Package,
  Plane,
  QrCode,
  Search,
  Settings2,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { useNetWorthSummary } from "@/components/shell/net-worth-pulse";
import { getLocalDb } from "@/lib/dexie";
import { transitionThemeWithBlob } from "@/lib/theme-transition";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/stores/workspace-store";
import type { ModuleId, Paise } from "@/types/hisaab";

interface CommandItem {
  id: string;
  group: string;
  title: string;
  subtitle?: string;
  amountPaise?: Paise;
  icon: LucideIcon;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTab: (tab: ModuleId) => void;
  onOpenPulse: () => void;
  onOpenQr: () => void;
  onOpenSettings: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onSelectTab,
  onOpenPulse,
  onOpenQr,
  onOpenSettings,
}: CommandPaletteProps) {
  const privacyBlur = useWorkspaceStore((s) => s.privacyBlur);
  const togglePrivacyBlur = useWorkspaceStore((s) => s.togglePrivacyBlur);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const setActiveWalletId = useWorkspaceStore((s) => s.setActiveWalletId);
  const setActiveBookId = useWorkspaceStore((s) => s.setActiveBookId);
  const setActiveTripId = useWorkspaceStore((s) => s.setActiveTripId);
  const acquireScrollLock = useWorkspaceStore((s) => s.acquireScrollLock);
  const releaseScrollLock = useWorkspaceStore((s) => s.releaseScrollLock);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  const pulse = useNetWorthSummary();

  // Only query IndexedDB across modules while the palette is open
  const searchSnapshot = useLiveQuery(async () => {
    if (!open) return null;
    const db = getLocalDb();
    const [
      wallets,
      transactions,
      invoices,
      clients,
      products,
      debtContacts,
      chandaBooks,
      chandaEntries,
      trips,
      tripExpenses,
      calcTapes,
    ] = await Promise.all([
      db.wallets.filter((w) => !w.deletedAt && !w.archived).toArray(),
      db.walletTransactions.filter((t) => !t.deletedAt).toArray(),
      db.invoices.filter((i) => !i.deletedAt).toArray(),
      db.clients.filter((c) => !c.deletedAt).toArray(),
      db.products.filter((p) => !p.deletedAt).toArray(),
      db.debtContacts.filter((c) => !c.deletedAt).toArray(),
      db.chandaBooks.filter((b) => !b.deletedAt).toArray(),
      db.chandaEntries.filter((e) => !e.deletedAt).toArray(),
      db.trips.filter((t) => !t.deletedAt).toArray(),
      db.tripExpenses.filter((e) => !e.deletedAt).toArray(),
      db.calcTapes.filter((t) => !t.deletedAt).toArray(),
    ]);

    return {
      wallets,
      transactions: transactions.sort((a, b) => b.date.localeCompare(a.date)),
      invoices: invoices.sort((a, b) => b.createdAt - a.createdAt),
      clients,
      products,
      debtContacts,
      chandaBooks,
      chandaEntries,
      trips,
      tripExpenses,
      calcTapes,
    };
  }, [open]);

  // Reset query & focus input when opened
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const results: CommandItem[] = [];

    const run = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const quickActions: CommandItem[] = [
      {
        id: "act-pulse",
        group: "Quick Actions",
        title: "Open Net-Worth Pulse",
        subtitle: "Liquid cash, invoice dues, Udhaar & 30-day savings",
        icon: TrendingUp,
        onSelect: run(onOpenPulse),
      },
      {
        id: "nav-wallet",
        group: "Workspaces",
        title: "Wallet",
        subtitle: "Ledger, cashflow, transfers & analytics",
        icon: Wallet,
        onSelect: run(() => onSelectTab("wallet")),
      },
      {
        id: "nav-invoice",
        group: "Workspaces",
        title: "Invoice Studio",
        subtitle: "GST invoices, clients, catalog & GSTR-1 Excel",
        icon: FileText,
        onSelect: run(() => onSelectTab("invoice")),
      },
      {
        id: "nav-debt",
        group: "Workspaces",
        title: "Udhaar",
        subtitle: "Receivables, payables, interest & passbooks",
        icon: HandCoins,
        onSelect: run(() => onSelectTab("debt")),
      },
      {
        id: "nav-calc",
        group: "Workspaces",
        title: "Calc",
        subtitle: "GST, EMI, SIP & saved calculation tapes",
        icon: Calculator,
        onSelect: run(() => onSelectTab("calculator")),
      },
      {
        id: "nav-books",
        group: "Workspaces",
        title: "Books",
        subtitle: "Chanda, Society, Club, Rent & Group books",
        icon: BookOpen,
        onSelect: run(() => onSelectTab("chanda")),
      },
      {
        id: "nav-trip",
        group: "Workspaces",
        title: "Trip",
        subtitle: "Group kitty, split expenses & settlements",
        icon: Plane,
        onSelect: run(() => onSelectTab("trip")),
      },
      {
        id: "act-privacy",
        group: "Quick Actions",
        title: privacyBlur ? "Disable Privacy Blur" : "Enable Privacy Blur",
        subtitle: "Hide or reveal all rupee figures across Hisaab",
        icon: privacyBlur ? EyeOff : Eye,
        onSelect: run(togglePrivacyBlur),
      },
      {
        id: "act-theme",
        group: "Quick Actions",
        title: "Switch Light / Dark Theme",
        subtitle: "Toggle visual color mode immediately",
        icon:
          typeof document !== "undefined" &&
          document.documentElement.classList.contains("dark")
            ? Sun
            : Moon,
        onSelect: run(() => {
          const isDark = document.documentElement.classList.contains("dark");
          transitionThemeWithBlob(isDark ? "light" : "dark", setTheme);
        }),
      },
      {
        id: "act-qr",
        group: "Quick Actions",
        title: "Smart Offline QR Sync",
        subtitle: "Transfer delta updates between devices offline",
        icon: QrCode,
        onSelect: run(onOpenQr),
      },
      {
        id: "act-settings",
        group: "Quick Actions",
        title: "Preferences & Vault",
        subtitle: "Cloud sync, PIN lock, numbering format & backup",
        icon: Settings2,
        onSelect: run(onOpenSettings),
      },
    ];

    if (!q) {
      return quickActions;
    }

    // Match Quick Actions
    for (const act of quickActions) {
      if (
        act.title.toLowerCase().includes(q) ||
        (act.subtitle && act.subtitle.toLowerCase().includes(q))
      ) {
        results.push(act);
      }
    }

    if (!searchSnapshot) return results;

    // 1. Wallets
    for (const w of searchSnapshot.wallets) {
      if (w.name.toLowerCase().includes(q) || w.type.toLowerCase().includes(q)) {
        results.push({
          id: `w-${w.id}`,
          group: "Wallets",
          title: w.name,
          subtitle: `${w.type.toUpperCase()} Wallet`,
          icon: Wallet,
          onSelect: run(() => {
            setActiveWalletId(w.id);
            onSelectTab("wallet");
          }),
        });
      }
    }

    // 2. Wallet Transactions (top 8 matches)
    let txHits = 0;
    for (const tx of searchSnapshot.transactions) {
      if (txHits >= 8) break;
      if (
        tx.note.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        tx.paymentMode.toLowerCase().includes(q)
      ) {
        txHits += 1;
        results.push({
          id: `tx-${tx.id}`,
          group: "Transactions",
          title: tx.note || tx.category,
          subtitle: `${tx.date} · ${tx.category} · ${tx.type}`,
          amountPaise: tx.amount,
          icon: Wallet,
          onSelect: run(() => {
            setActiveWalletId(tx.walletId);
            onSelectTab("wallet");
          }),
        });
      }
    }

    // 3. Invoices (top 8 matches)
    let invHits = 0;
    for (const inv of searchSnapshot.invoices) {
      if (invHits >= 8) break;
      if (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientSnapshot.name.toLowerCase().includes(q) ||
        inv.clientSnapshot.gstin.toLowerCase().includes(q)
      ) {
        invHits += 1;
        results.push({
          id: `inv-${inv.id}`,
          group: "Invoices",
          title: `${inv.invoiceNumber} · ${inv.clientSnapshot.name}`,
          subtitle: `${inv.issueDate} · ${inv.status.toUpperCase()}`,
          amountPaise: inv.grandTotal,
          icon: FileText,
          onSelect: run(() => onSelectTab("invoice")),
        });
      }
    }

    // 4. Saved Clients (top 6)
    let clientHits = 0;
    for (const c of searchSnapshot.clients) {
      if (clientHits >= 6) break;
      if (
        c.name.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      ) {
        clientHits += 1;
        results.push({
          id: `cli-${c.id}`,
          group: "Clients",
          title: c.name,
          subtitle: c.gstin || c.phone || c.stateName,
          icon: Users,
          onSelect: run(() => onSelectTab("invoice")),
        });
      }
    }

    // 5. Products Catalog (top 6)
    let prodHits = 0;
    for (const p of searchSnapshot.products) {
      if (prodHits >= 6) break;
      if (
        p.name.toLowerCase().includes(q) ||
        p.hsnSac.toLowerCase().includes(q)
      ) {
        prodHits += 1;
        results.push({
          id: `prod-${p.id}`,
          group: "Catalog",
          title: p.name,
          subtitle: `HSN ${p.hsnSac || "—"} · GST ${p.gstRate}%`,
          amountPaise: p.unitPrice,
          icon: Package,
          onSelect: run(() => onSelectTab("invoice")),
        });
      }
    }

    // 6. Udhaar Contacts (top 6)
    let debtHits = 0;
    for (const c of searchSnapshot.debtContacts) {
      if (debtHits >= 6) break;
      if (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      ) {
        debtHits += 1;
        results.push({
          id: `debt-${c.id}`,
          group: "Udhaar",
          title: c.name,
          subtitle: c.phone || "Udhaar Contact",
          icon: HandCoins,
          onSelect: run(() => onSelectTab("debt")),
        });
      }
    }

    // 7. Books & Book Entries (top 8)
    const bookMap = new Map(searchSnapshot.chandaBooks.map((b) => [b.id, b]));
    for (const b of searchSnapshot.chandaBooks) {
      if (b.title.toLowerCase().includes(q)) {
        results.push({
          id: `book-${b.id}`,
          group: "Books",
          title: b.title,
          subtitle: `${b.bookType} · ${b.year}`,
          icon: BookOpen,
          onSelect: run(() => {
            setActiveBookId(b.id);
            onSelectTab("chanda");
          }),
        });
      }
    }
    let chandaHits = 0;
    for (const entry of searchSnapshot.chandaEntries) {
      if (chandaHits >= 6) break;
      if (
        entry.name.toLowerCase().includes(q) ||
        entry.receiptNo.toLowerCase().includes(q) ||
        (entry.phone ?? "").toLowerCase().includes(q)
      ) {
        chandaHits += 1;
        const parent = bookMap.get(entry.bookId);
        results.push({
          id: `ce-${entry.id}`,
          group: "Book Entries",
          title: entry.name,
          subtitle: `${parent?.title || "Book"} · ${entry.receiptNo || entry.date}`,
          amountPaise: entry.paidAmount,
          icon: BookOpen,
          onSelect: run(() => {
            setActiveBookId(entry.bookId);
            onSelectTab("chanda");
          }),
        });
      }
    }

    // 8. Trips & Trip Expenses (top 6)
    const tripMap = new Map(searchSnapshot.trips.map((t) => [t.id, t]));
    for (const t of searchSnapshot.trips) {
      if (t.title.toLowerCase().includes(q)) {
        results.push({
          id: `trip-${t.id}`,
          group: "Trips",
          title: t.title,
          subtitle: `${t.startDate}${t.endDate ? ` → ${t.endDate}` : ""}`,
          icon: Plane,
          onSelect: run(() => {
            setActiveTripId(t.id);
            onSelectTab("trip");
          }),
        });
      }
    }
    let tripExpHits = 0;
    for (const exp of searchSnapshot.tripExpenses) {
      if (tripExpHits >= 5) break;
      if (
        exp.title.toLowerCase().includes(q) ||
        exp.category.toLowerCase().includes(q)
      ) {
        tripExpHits += 1;
        const parent = tripMap.get(exp.tripId);
        results.push({
          id: `te-${exp.id}`,
          group: "Trip Expenses",
          title: exp.title,
          subtitle: `${parent?.title || "Trip"} · ${exp.date}`,
          amountPaise: exp.totalAmount,
          icon: Plane,
          onSelect: run(() => {
            setActiveTripId(exp.tripId);
            onSelectTab("trip");
          }),
        });
      }
    }

    // 9. Calc Tapes (top 4)
    let tapeHits = 0;
    for (const tape of searchSnapshot.calcTapes) {
      if (tapeHits >= 4) break;
      if (tape.title.toLowerCase().includes(q)) {
        tapeHits += 1;
        results.push({
          id: `tape-${tape.id}`,
          group: "Calc Tapes",
          title: tape.title,
          subtitle: `${tape.lines.length} line(s)`,
          icon: Calculator,
          onSelect: run(() => onSelectTab("calculator")),
        });
      }
    }

    return results;
  }, [
    query,
    searchSnapshot,
    privacyBlur,
    onClose,
    onOpenPulse,
    onSelectTab,
    togglePrivacyBlur,
    setTheme,
    onOpenQr,
    onOpenSettings,
    setActiveWalletId,
    setActiveBookId,
    setActiveTripId,
  ]);

  const clampedIndex =
    items.length === 0 ? 0 : Math.min(activeIndex, items.length - 1);

  // Pause Lenis background scroll while CommandPalette is open
  useEffect(() => {
    if (!open) return;
    acquireScrollLock();
    return () => {
      releaseScrollLock();
    };
  }, [open, acquireScrollLock, releaseScrollLock]);

  // Keep keyboard-selected item visible inside the scrollable results list
  useEffect(() => {
    if (!open) return;
    activeItemRef.current?.scrollIntoView({ block: "nearest" });
  }, [open, clampedIndex]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length === 0 ? 0 : (prev + 1) % items.length
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
        );
      } else if (e.key === "Enter" && items[clampedIndex]) {
        e.preventDefault();
        items[clampedIndex].onSelect();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, items, clampedIndex, onClose]);

  if (!open) return null;

  return (
    <div
      data-lenis-prevent=""
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] sm:pt-[12vh] px-3 bg-ink/45 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global Search & Command Palette"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-surface border border-border shadow-2xl overflow-hidden flex flex-col max-h-[76dvh]"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border">
          <Search className="h-4 w-4 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Search wallets, invoices, clients, Udhaar, books, trips..."
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="p-1 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-canvas border border-border font-mono text-[10px] text-ink-muted">
            ESC
          </kbd>
        </div>

        {/* Live Net-Worth Quick Strip (shown when search is empty) */}
        {!query.trim() && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenPulse();
            }}
            className="mx-3 mt-3 rounded-xl bg-accent/10 border border-accent/25 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-accent/15 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-accent flex items-center gap-1">
                <TrendingUp className="h-3 w-3" /> Net-Worth Pulse
              </span>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 mt-0.5">
                <PrivacyAmount
                  paise={pulse.netWorth}
                  className="font-display text-base font-bold text-ink"
                />
                <span className="text-[11px] text-ink-muted">
                  Cash <PrivacyAmount paise={pulse.liquidCash} /> · Dues{" "}
                  <PrivacyAmount paise={pulse.unpaidInvoicesPaise} />
                </span>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-accent shrink-0">
              Details →
            </span>
          </button>
        )}

        {/* Results List */}
        <div
          data-lenis-prevent=""
          className="overflow-y-auto overscroll-contain p-2 space-y-1 flex-1"
        >
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-muted">
              No matches found for &ldquo;{query}&rdquo; across your local vault.
            </div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === clampedIndex;
              const showGroupHeader =
                idx === 0 || items[idx - 1].group !== item.group;

              return (
                <div key={item.id}>
                  {showGroupHeader && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      {item.group}
                    </div>
                  )}
                  <button
                    ref={isSelected ? activeItemRef : null}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.onSelect}
                    className={cn(
                      "w-full rounded-xl px-3 py-2 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer",
                      isSelected
                        ? "bg-accent/12 text-ink"
                        : "text-ink hover:bg-canvas"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "h-8 w-8 rounded-lg flex items-center justify-center shrink-0",
                          isSelected
                            ? "bg-accent text-accent-fg"
                            : "bg-canvas border border-border text-accent"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink truncate">
                          {item.title}
                        </div>
                        {item.subtitle && (
                          <div className="text-[11px] text-ink-muted truncate">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.amountPaise !== undefined && (
                        <PrivacyAmount
                          paise={item.amountPaise}
                          className="text-xs font-bold text-ink"
                        />
                      )}
                      {isSelected && (
                        <CornerDownLeft className="h-3.5 w-3.5 text-accent" />
                      )}
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-4 py-2 border-t border-border bg-canvas/70 flex items-center justify-between text-[10px] text-ink-muted">
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="font-mono">100% Offline Search</span>
        </div>
      </div>
    </div>
  );
}
