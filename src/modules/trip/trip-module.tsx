"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Coins,
  FileText,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Plane,
  Plus,
  Receipt,
  Scale,
  Settings,
  Smartphone,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { pushTripTransferToUdhaar } from "@/lib/cross-module-bridges";
import { useWorkspaceStore } from "@/stores/workspace-store";
import {
  buildTripWhatsAppSummaryUrl,
  buildUpiPayUri,
  computeTripAnalytics,
  TRIP_CATEGORIES,
  type SettlementTransfer,
} from "@/modules/trip/settlement-engine";
import { exportTripPdf } from "@/modules/trip/trip-exports";
import { ExpenseSheet } from "@/modules/trip/expense-sheet";
import { cn, formatDisplayDate, getLocalIsoDate } from "@/lib/utils";
import type {
  DebtDirection,
  Paise,
  Trip,
  TripExpense,
  TripKittyDeposit,
  TripMember,
} from "@/types/hisaab";

export function TripModule() {
  const locale = useWorkspaceStore((s) => s.locale);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);
  const dispatchBridge = useWorkspaceStore((s) => s.dispatchBridge);

  const trips = useLiveQuery(async () => {
    const all = await getLocalDb().trips.toArray();
    return all
      .filter((t) => t.deletedAt === null)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, []);

  const [activeTripId, setActiveTripId] = useState<string | null>(null);
  const activeTrip: Trip | null = useMemo(() => {
    if (!trips || trips.length === 0) return null;
    return trips.find((t) => t.id === activeTripId) ?? trips[0];
  }, [trips, activeTripId]);

  const members = useLiveQuery(async () => {
    if (!activeTrip) return [] as TripMember[];
    const rows = await getLocalDb()
      .tripMembers.where("tripId")
      .equals(activeTrip.id)
      .toArray();
    return rows
      .filter((m) => m.deletedAt === null)
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [activeTrip?.id]);

  const deposits = useLiveQuery(async () => {
    if (!activeTrip) return [] as TripKittyDeposit[];
    const rows = await getLocalDb()
      .tripKittyDeposits.where("tripId")
      .equals(activeTrip.id)
      .toArray();
    return rows
      .filter((d) => d.deletedAt === null)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeTrip?.id]);

  const expenses = useLiveQuery(async () => {
    if (!activeTrip) return [] as TripExpense[];
    const rows = await getLocalDb()
      .tripExpenses.where("tripId")
      .equals(activeTrip.id)
      .toArray();
    return rows
      .filter((e) => e.deletedAt === null)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [activeTrip?.id]);

  const [subTab, setSubTab] = useState<"expenses" | "settle" | "analytics">(
    "expenses"
  );
  const [exportingPdf, setExportingPdf] = useState(false);

  // Sheets
  const [tripSheetOpen, setTripSheetOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [memberSheetOpen, setMemberSheetOpen] = useState(false);
  const [kittySheetOpen, setKittySheetOpen] = useState(false);
  const [expenseSheetOpen, setExpenseSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TripExpense | null>(null);

  // Push to Udhaar Bridge State
  const [pushTarget, setPushTarget] = useState<SettlementTransfer | null>(null);
  const [pushDirection, setPushDirection] = useState<DebtDirection>("receive");
  const [pushToast, setPushToast] = useState<string | null>(null);

  // Trip Form
  const [tTitle, setTTitle] = useState("");
  const [tStart, setTStart] = useState(() => getLocalIsoDate());
  const [tEnd, setTEnd] = useState(() => getLocalIsoDate());
  const [tKitty, setTKitty] = useState(true);
  const [tripError, setTripError] = useState<string | null>(null);

  // Member Form
  const [editingMember, setEditingMember] = useState<TripMember | null>(null);
  const [mName, setMName] = useState("");
  const [mPhone, setMPhone] = useState("");
  const [mUpi, setMUpi] = useState("");
  const [memberError, setMemberError] = useState<string | null>(null);

  // Kitty Deposit Form
  const [editingDeposit, setEditingDeposit] = useState<TripKittyDeposit | null>(null);
  const [kMemberId, setKMemberId] = useState("");
  const [kAmount, setKAmount] = useState<Paise>(0);
  const [kDate, setKDate] = useState(() => getLocalIsoDate());
  const [kNote, setKNote] = useState("");

  const safeMembers = members ?? [];
  const safeDeposits = deposits ?? [];
  const safeExpenses = expenses ?? [];

  const analytics = useMemo(() => {
    if (!activeTrip) return null;
    return computeTripAnalytics({
      trip: activeTrip,
      members: safeMembers,
      deposits: safeDeposits,
      expenses: safeExpenses,
    });
  }, [activeTrip, safeMembers, safeDeposits, safeExpenses]);

  const memberNameMap = useMemo(
    () => new Map(safeMembers.map((m) => [m.id, m.name])),
    [safeMembers]
  );

  // Trip CRUD
  const openCreateTrip = () => {
    const today = getLocalIsoDate();
    setEditingTrip(null);
    setTTitle("");
    setTStart(today);
    setTEnd(today);
    setTKitty(true);
    setTripSheetOpen(true);
  };

  const openEditTrip = (trip: Trip) => {
    setEditingTrip(trip);
    setTTitle(trip.title);
    setTStart(trip.startDate);
    setTEnd(trip.endDate);
    setTKitty(trip.kittyEnabled);
    setTripSheetOpen(true);
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = tTitle.trim();
    if (!title) {
      setTripError("Enter a trip name.");
      return;
    }
    setTripError(null);
    const db = getLocalDb();

    if (editingTrip) {
      await db.trips.update(editingTrip.id, {
        title,
        startDate: tStart,
        endDate: tEnd,
        kittyEnabled: tKitty,
        ...touchSyncMeta(),
      });
    } else {
      const created: Trip = {
        ...createSyncMeta(),
        title,
        startDate: tStart,
        endDate: tEnd,
        kittyEnabled: tKitty,
        publicShareId: null,
      };
      await db.trips.add(created);
      setActiveTripId(created.id);
    }
    setTripSheetOpen(false);
  };

  const handleDeleteTrip = async (trip: Trip) => {
    const ok = await confirmAction({
      title: `Delete trip "${trip.title}"?`,
      message: "This hides the trip from your active list. You can undo right after.",
      confirmLabel: "Delete Trip",
      destructive: true,
    });
    if (!ok) return;
    await softDeleteRecord(getLocalDb().trips, trip.id);
    setActiveTripId(null);
    setTripSheetOpen(false);
    showToast({
      message: `Deleted trip "${trip.title}"`,
      onUndo: () => restoreSoftDeletedRecord(getLocalDb().trips, trip.id),
    });
  };

  // Member CRUD
  const startEditMember = (m: TripMember) => {
    setEditingMember(m);
    setMName(m.name);
    setMPhone(m.phone);
    setMUpi(m.upiId);
  };

  const resetMemberForm = () => {
    setEditingMember(null);
    setMName("");
    setMPhone("");
    setMUpi("");
    setMemberError(null);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    if (!mName.trim()) {
      setMemberError("Enter a traveler name.");
      return;
    }
    setMemberError(null);
    const db = getLocalDb();
    if (editingMember) {
      await db.tripMembers.update(editingMember.id, {
        name: mName.trim(),
        phone: mPhone.trim(),
        upiId: mUpi.trim(),
        ...touchSyncMeta(),
      });
    } else {
      await db.tripMembers.add({
        ...createSyncMeta(),
        tripId: activeTrip.id,
        name: mName.trim(),
        phone: mPhone.trim(),
        upiId: mUpi.trim(),
      });
    }
    resetMemberForm();
  };

  const handleDeleteMember = async (m: TripMember) => {
    const ok = await confirmAction({
      title: `Remove "${m.name}"?`,
      message:
        "Existing expenses referencing them will keep their math intact.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    if (editingMember?.id === m.id) resetMemberForm();
    await softDeleteRecord(getLocalDb().tripMembers, m.id);
    showToast({
      message: `Removed "${m.name}"`,
      onUndo: () => restoreSoftDeletedRecord(getLocalDb().tripMembers, m.id),
    });
  };

  // Kitty Deposit CRUD
  const startEditDeposit = (d: TripKittyDeposit) => {
    setEditingDeposit(d);
    setKMemberId(d.memberId);
    setKAmount(d.amount);
    setKDate(d.date);
    setKNote(d.note);
  };

  const resetDepositForm = () => {
    setEditingDeposit(null);
    setKAmount(0);
    setKDate(getLocalIsoDate());
    setKNote("");
  };

  const handleAddDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetMember = kMemberId || safeMembers[0]?.id;
    if (!activeTrip || !targetMember || kAmount <= 0) return;
    const db = getLocalDb();

    if (editingDeposit) {
      await db.tripKittyDeposits.update(editingDeposit.id, {
        memberId: targetMember,
        amount: kAmount,
        date: kDate,
        note: kNote.trim(),
        ...touchSyncMeta(),
      });
    } else {
      await db.tripKittyDeposits.add({
        ...createSyncMeta(),
        tripId: activeTrip.id,
        memberId: targetMember,
        amount: kAmount,
        date: kDate,
        note: kNote.trim(),
      });
    }
    resetDepositForm();
  };

  const handleWhatsAppSummary = () => {
    if (!activeTrip || !analytics) return;
    const url = buildTripWhatsAppSummaryUrl({
      trip: activeTrip,
      analytics,
      locale,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handlePdfExport = async () => {
    if (!activeTrip || !analytics) return;
    setExportingPdf(true);
    try {
      await exportTripPdf({
        trip: activeTrip,
        expenses: safeExpenses,
        analytics,
        locale,
      });
    } catch (err) {
      showToast({
        message:
          err instanceof Error ? err.message : "Failed to export Trip PDF.",
      });
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="font-display text-2xl font-bold text-ink">
            Trip &amp; Group Split
          </h1>
          {activeTrip && analytics && (
            <span className="rounded-full bg-accent/12 px-2.5 py-0.5 text-xs font-semibold text-accent">
              {analytics.tripDays}d · {safeMembers.length} travelers
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <CustomDropdown
            label="Trips"
            icon={<Plane className="h-3.5 w-3.5 text-accent" />}
            badge={trips?.length ?? 0}
            items={[
              ...(trips ?? []).map((t) => ({
                id: t.id,
                label: t.title,
                sublabel: `${formatDisplayDate(t.startDate)} → ${formatDisplayDate(t.endDate)}`,
                icon: <Plane className="h-3.5 w-3.5 text-ink-muted" />,
                selected: activeTrip?.id === t.id,
                onSelect: () => setActiveTripId(t.id),
              })),
              {
                id: "new-trip",
                label: "New Trip",
                icon: <Plus className="h-3.5 w-3.5 text-accent" />,
                dividerBefore: (trips?.length ?? 0) > 0,
                onSelect: openCreateTrip,
              },
            ]}
          />

          {activeTrip && (
            <CustomDropdown
              label="Actions"
              icon={<MoreHorizontal className="h-3.5 w-3.5 text-accent" />}
              align="right"
              items={[
                {
                  id: "members",
                  label: `Members (${safeMembers.length})`,
                  icon: <Users className="h-3.5 w-3.5 text-accent" />,
                  onSelect: () => setMemberSheetOpen(true),
                },
                ...(activeTrip.kittyEnabled
                  ? [
                      {
                        id: "kitty",
                        label: "Kitty Pool",
                        icon: <Coins className="h-3.5 w-3.5 text-warning" />,
                        onSelect: () => {
                          setKMemberId(safeMembers[0]?.id ?? "");
                          setKittySheetOpen(true);
                        },
                      },
                    ]
                  : []),
                {
                  id: "whatsapp",
                  label: "WhatsApp Summary",
                  icon: <MessageCircle className="h-3.5 w-3.5 text-income" />,
                  dividerBefore: true,
                  onSelect: handleWhatsAppSummary,
                },
                {
                  id: "pdf",
                  label: exportingPdf ? "Exporting PDF..." : "Export PDF",
                  icon: <FileText className="h-3.5 w-3.5 text-expense" />,
                  disabled: exportingPdf,
                  onSelect: () => void handlePdfExport(),
                },
                {
                  id: "settings",
                  label: "Trip Settings",
                  icon: <Settings className="h-3.5 w-3.5 text-ink-muted" />,
                  dividerBefore: true,
                  onSelect: () => openEditTrip(activeTrip),
                },
              ]}
            />
          )}
        </div>
      </div>

      {/* Empty State */}
      {trips && trips.length === 0 && (
        <div className="rounded-3xl bg-surface border border-border p-8 text-center space-y-4">
          <div className="h-12 w-12 rounded-2xl bg-accent/12 text-accent flex items-center justify-center mx-auto">
            <Plane className="h-6 w-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="font-display text-lg font-bold text-ink">
              Plan a trip or group expense ledger
            </h2>
            <p className="text-xs text-ink-muted">
              Track shared Kitty advance pools, split bills by Equal, Exact,
              Percentage, or Shares, and compute the fewest possible settlement
              transfers.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateTrip}
            className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create First Trip
          </button>
        </div>
      )}

      {activeTrip && analytics && (
        <>
          {/* KPI Summary Strip */}
          <div className="rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                <div className="text-[11px] text-ink-muted truncate">Total Spend</div>
                <PrivacyAmount
                  paise={analytics.totalSpend}
                  omitZeroPaise
                  className="text-sm sm:text-base font-bold text-ink mt-0.5 block truncate"
                />
              </div>
              <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                <div className="text-[11px] text-ink-muted truncate">Avg / Person</div>
                <PrivacyAmount
                  paise={analytics.avgPerPerson}
                  omitZeroPaise
                  className="text-sm sm:text-base font-bold text-accent mt-0.5 block truncate"
                />
              </div>
              <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                <div className="text-[11px] text-ink-muted truncate">
                  Avg / Day ({analytics.tripDays}d)
                </div>
                <PrivacyAmount
                  paise={analytics.avgPerDay}
                  omitZeroPaise
                  className="text-sm sm:text-base font-bold text-ink mt-0.5 block truncate"
                />
              </div>
              {activeTrip.kittyEnabled ? (
                <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                  <div className="text-[11px] text-ink-muted truncate">
                    Kitty Remaining
                  </div>
                  <PrivacyAmount
                    paise={analytics.kittyRemaining}
                    omitZeroPaise
                    className={cn(
                      "text-sm sm:text-base font-bold mt-0.5 block truncate",
                      analytics.kittyRemaining < 0
                        ? "text-expense"
                        : "text-income"
                    )}
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-canvas p-3">
                  <div className="text-[11px] text-ink-muted">
                    Transfers Needed
                  </div>
                  <div className="font-mono text-base font-bold text-ink mt-0.5">
                    {analytics.transfers.length}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sub-Tabs & Export Actions */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-xl bg-surface border border-border p-1">
              <button
                type="button"
                onClick={() => setSubTab("expenses")}
                className={cn(
                  "min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer",
                  subTab === "expenses"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <Receipt className="h-3.5 w-3.5" />
                Expenses ({safeExpenses.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab("settle")}
                className={cn(
                  "min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer",
                  subTab === "settle"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <Scale className="h-3.5 w-3.5" />
                Settle ({analytics.transfers.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab("analytics")}
                className={cn(
                  "min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer",
                  subTab === "analytics"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Analytics
              </button>
            </div>

            <span className="text-xs font-semibold text-ink-muted truncate">
              {activeTrip.title}
            </span>
          </div>

          {/* Prompt to Add Members First */}
          {safeMembers.length === 0 ? (
            <div className="rounded-2xl bg-surface border border-dashed border-border p-8 text-center space-y-3">
              <Users className="h-7 w-7 text-accent mx-auto" />
              <p className="text-sm font-semibold text-ink">
                Add trip members to start splitting expenses
              </p>
              <button
                type="button"
                onClick={() => setMemberSheetOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                Add Trip Members
              </button>
            </div>
          ) : subTab === "expenses" ? (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setEditingExpense(null);
                    setExpenseSheetOpen(true);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Add Expense
                </button>
              </div>

              {safeExpenses.length === 0 ? (
                <div className="rounded-2xl bg-surface border border-dashed border-border p-10 text-center text-xs text-ink-muted">
                  No expenses logged yet. Tap <strong>Add Expense</strong> to
                  record your first bill.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {safeExpenses.map((exp) => {
                    const cat = TRIP_CATEGORIES.find(
                      (c) => c.id === exp.category
                    );
                    const payerLabel = exp.paidFromKitty
                      ? "Paid from Kitty Pool"
                      : exp.payers
                          .map(
                            (p) =>
                              memberNameMap.get(p.memberId) ?? "Former Member"
                          )
                          .join(" + ");

                    return (
                      <div
                        key={exp.id}
                        className="rounded-2xl bg-surface border border-border p-4 shadow-xs flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-ink">
                              {exp.title}
                            </span>
                            <span className="rounded-full bg-canvas border border-border px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                              {cat?.label ?? exp.category}
                            </span>
                            <span className="rounded-full bg-accent/12 px-2 py-0.5 text-[10px] font-semibold capitalize text-accent">
                              {exp.splitMethod}
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted truncate">
                            {formatDisplayDate(exp.date)} · {payerLabel} · split among{" "}
                            {exp.shares.length}
                            {exp.note ? ` · ${exp.note}` : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <PrivacyAmount
                            paise={exp.totalAmount}
                            omitZeroPaise
                            className="text-sm font-bold text-ink"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpense(exp);
                              setExpenseSheetOpen(true);
                            }}
                            aria-label="Edit expense"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-canvas hover:text-ink cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void softDeleteRecord(
                                getLocalDb().tripExpenses,
                                exp.id
                              ).then(() => {
                                showToast({
                                  message: `Deleted "${exp.title}"`,
                                  onUndo: () =>
                                    restoreSoftDeletedRecord(
                                      getLocalDb().tripExpenses,
                                      exp.id
                                    ),
                                });
                              });
                            }}
                            aria-label="Delete expense"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-expense/12 hover:text-expense cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : subTab === "settle" ? (
            <div className="space-y-4">
              {/* Greedy Min-Cash-Flow Transfers */}
              <div className="rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-3">
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    Min-Cash-Flow Settlement Plan
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Exact fewest transfers needed to settle all group dues
                    {activeTrip.kittyEnabled ? " including Kitty refunds." : "."}
                  </p>
                </div>

                {analytics.transfers.length === 0 ? (
                  <div className="rounded-xl bg-income/10 border border-income/30 p-4 text-xs font-semibold text-income">
                    Everyone is settled — zero transfers required!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {analytics.transfers.map((t, idx) => (
                      <div
                        key={`${t.fromId}-${t.toId}-${idx}`}
                        className="rounded-xl bg-canvas border border-border p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <span>{t.fromName}</span>
                          <ArrowRight className="h-4 w-4 text-accent" />
                          <span>{t.toName}</span>
                          {t.isKittyRefund && (
                            <span className="rounded-full bg-income/12 px-2 py-0.5 text-[10px] font-semibold text-income">
                              Kitty Refund
                            </span>
                          )}
                          {t.isKittyTopUp && (
                            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
                              Kitty Top-Up
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <PrivacyAmount
                            paise={t.amount}
                            className="text-sm font-bold text-accent"
                          />
                          {t.toUpiId && !t.isKittyTopUp && (
                            <a
                              href={buildUpiPayUri({
                                upiId: t.toUpiId,
                                payeeName: t.toName,
                                amountPaise: t.amount,
                                note: `${activeTrip.title} Settlement`,
                              })}
                              className="min-h-[36px] px-2.5 rounded-lg bg-accent text-white text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Smartphone className="h-3.5 w-3.5" />
                              UPI Pay
                            </a>
                          )}
                          {!t.isKittyRefund && !t.isKittyTopUp && (
                            <button
                              type="button"
                              onClick={() => {
                                setPushDirection("receive");
                                setPushTarget(t);
                              }}
                              className="min-h-[36px] px-2.5 rounded-lg bg-surface border border-border hover:border-accent text-[11px] font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5 text-accent" />
                              Push to Udhaar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              dispatchBridge({
                                target: "wallet",
                                amountPaise: t.amount,
                                note: `${activeTrip.title}: ${t.fromName} → ${t.toName}`,
                                source: "trip",
                              })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-surface border border-border hover:border-income text-[11px] font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Wallet className="h-3.5 w-3.5 text-income" />
                            Log to Wallet
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Per-Person Ledger */}
              <div className="rounded-2xl bg-surface border border-border overflow-hidden shadow-xs">
                <div data-lenis-prevent="" className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-canvas/70 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-3 pl-4 pr-2">Member</th>
                        <th className="py-3 px-2 text-right">Paid + Kitty</th>
                        <th className="py-3 px-2 text-right">Fair Share</th>
                        <th className="py-3 pl-2 pr-4 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.balances.map((b) => (
                        <tr
                          key={b.memberId}
                          className="border-b border-border/60 last:border-0"
                        >
                          <td className="py-3 pl-4 pr-2 font-semibold text-ink">
                            {b.name}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <PrivacyAmount
                              paise={b.totalContributed}
                              omitZeroPaise
                            />
                          </td>
                          <td className="py-3 px-2 text-right">
                            <PrivacyAmount
                              paise={b.totalConsumed}
                              omitZeroPaise
                            />
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right font-bold">
                            <PrivacyAmount
                              paise={b.netBalance}
                              showSign
                              omitZeroPaise
                              className={
                                b.netBalance > 0
                                  ? "text-income"
                                  : b.netBalance < 0
                                    ? "text-expense"
                                    : "text-ink-muted"
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Category Analytics Tab */
            <div className="rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-4">
              <h2 className="font-display text-base font-bold text-ink">
                Category Spend Breakdown
              </h2>
              {analytics.categories.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Add expenses to see category analytics.
                </p>
              ) : (
                <div className="space-y-3">
                  {analytics.categories.map((cat) => (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink">
                          {cat.label}
                        </span>
                        <span className="font-mono text-ink-muted">
                          <PrivacyAmount
                            paise={cat.amount}
                            omitZeroPaise
                            className="text-ink font-semibold"
                          />{" "}
                          ({cat.percent}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-canvas overflow-hidden">
                        <div
                          style={{
                            width: `${Math.min(100, cat.percent)}%`,
                            backgroundColor: cat.color,
                          }}
                          className="h-full rounded-full"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Create / Edit Trip Sheet */}
      <BottomSheet
        open={tripSheetOpen}
        onClose={() => setTripSheetOpen(false)}
        title={editingTrip ? "Trip Settings" : "Create New Trip"}
      >
        <form onSubmit={(e) => void handleSaveTrip(e)} className="space-y-3.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Trip Name *
            </span>
            <input
              type="text"
              required
              value={tTitle}
              onChange={(e) => {
                setTTitle(e.target.value);
                if (tripError) setTripError(null);
              }}
              placeholder="e.g. Darjeeling Road Trip 2026"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Start Date
              </span>
              <input
                type="date"
                value={tStart}
                onChange={(e) => setTStart(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                End Date
              </span>
              <input
                type="date"
                value={tEnd}
                onChange={(e) => setTEnd(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={tKitty}
              onChange={(e) => setTKitty(e.target.checked)}
              className="h-4 w-4 accent-accent rounded"
            />
            <span className="text-xs text-ink">
              Enable Trip Advance Pool (Kitty Mode)
            </span>
          </label>

          {tripError && (
            <p className="text-xs font-medium text-expense">{tripError}</p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingTrip ? (
              <button
                type="button"
                onClick={() => void handleDeleteTrip(editingTrip)}
                className="min-h-[44px] px-3.5 rounded-xl bg-expense/12 text-expense text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete Trip
              </button>
            ) : (
              <div />
            )}
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer"
            >
              {editingTrip ? "Save Trip" : "Create Trip"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Members Manager Sheet */}
      {activeTrip && (
        <BottomSheet
          open={memberSheetOpen}
          onClose={() => {
            setMemberSheetOpen(false);
            resetMemberForm();
          }}
          title="Trip Members"
          description={`${activeTrip.title} · Add UPI IDs for 1-tap settlement`}
        >
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleAddMember(e)}
              className="space-y-2.5"
            >
              <input
                type="text"
                required
                value={mName}
                onChange={(e) => {
                  setMName(e.target.value);
                  if (memberError) setMemberError(null);
                }}
                placeholder="Traveler name *"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="tel"
                  inputMode="tel"
                  value={mPhone}
                  onChange={(e) => setMPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="w-full min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
                />
                <input
                  type="text"
                  value={mUpi}
                  onChange={(e) => setMUpi(e.target.value)}
                  placeholder="UPI ID (optional)"
                  className="w-full min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
                />
              </div>
              {memberError && (
                <p className="text-xs font-medium text-expense">{memberError}</p>
              )}
              <div className="flex items-center gap-2">
                {editingMember && (
                  <button
                    type="button"
                    onClick={resetMemberForm}
                    className="min-h-[44px] px-3.5 rounded-xl bg-surface border border-border text-xs font-semibold text-ink-muted cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-accent text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  {editingMember ? "Update Member" : "Add Member"}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {safeMembers.map((m) => (
                <div
                  key={m.id}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl bg-canvas border px-3.5 py-2.5",
                    editingMember?.id === m.id ? "border-accent" : "border-border"
                  )}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink">
                      {m.name}
                    </div>
                    <div className="text-[11px] text-ink-muted font-mono truncate">
                      {[m.phone, m.upiId].filter(Boolean).join(" · ") ||
                        "No phone/UPI"}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditMember(m)}
                      aria-label={`Edit ${m.name}`}
                      className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMember(m)}
                      aria-label={`Remove ${m.name}`}
                      className="min-h-[36px] min-w-[34px] flex items-center justify-center rounded-lg text-ink-muted hover:text-expense cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </BottomSheet>
      )}

      {/* Kitty Pool Deposits Sheet */}
      {activeTrip && analytics && (
        <BottomSheet
          open={kittySheetOpen}
          onClose={() => {
            setKittySheetOpen(false);
            resetDepositForm();
          }}
          title="Trip Advance Pool (Kitty)"
          description={`Deposited: ₹${(analytics.kittyDeposited / 100).toFixed(0)} · Spent: ₹${(analytics.kittySpent / 100).toFixed(0)}`}
        >
          <div className="space-y-4">
            <form
              onSubmit={(e) => void handleAddDeposit(e)}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={kMemberId || safeMembers[0]?.id || ""}
                  onChange={(e) => setKMemberId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
                >
                  {safeMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <MoneyInput valuePaise={kAmount} onChangePaise={setKAmount} />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="date"
                  value={kDate}
                  onChange={(e) => setKDate(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
                />
                <input
                  type="text"
                  value={kNote}
                  onChange={(e) => setKNote(e.target.value)}
                  placeholder="Note (e.g. Advance)"
                  className="w-full min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
                />
              </div>

              {(safeMembers.length === 0 || kAmount <= 0) && (
                <p className="text-xs text-ink-muted">
                  {safeMembers.length === 0
                    ? "Add at least 1 trip member first."
                    : "Enter a deposit amount greater than ₹0."}
                </p>
              )}
              <div className="flex items-center gap-2">
                {editingDeposit && (
                  <button
                    type="button"
                    onClick={resetDepositForm}
                    className="min-h-[44px] px-3.5 rounded-xl bg-surface border border-border text-xs font-semibold text-ink-muted cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  disabled={kAmount <= 0 || safeMembers.length === 0}
                  className="flex-1 min-h-[44px] rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {editingDeposit ? "Update Kitty Deposit" : "Add Kitty Deposit"}
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {safeDeposits.map((d) => (
                <div
                  key={d.id}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-xl bg-canvas border px-3.5 py-2.5",
                    editingDeposit?.id === d.id ? "border-accent" : "border-border"
                  )}
                >
                  <div>
                    <div className="text-xs font-semibold text-ink">
                      {memberNameMap.get(d.memberId) ?? "Former Member"}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {formatDisplayDate(d.date)}
                      {d.note ? ` · ${d.note}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <PrivacyAmount
                      paise={d.amount}
                      omitZeroPaise
                      className="text-xs font-bold text-income mr-1"
                    />
                    <button
                      type="button"
                      onClick={() => startEditDeposit(d)}
                      aria-label="Edit kitty deposit"
                      className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingDeposit?.id === d.id) resetDepositForm();
                        void softDeleteRecord(
                          getLocalDb().tripKittyDeposits,
                          d.id
                        ).then(() => {
                          showToast({
                            message: "Kitty deposit deleted",
                            onUndo: () =>
                              restoreSoftDeletedRecord(
                                getLocalDb().tripKittyDeposits,
                                d.id
                              ),
                          });
                        });
                      }}
                      aria-label="Delete kitty deposit"
                      className="min-h-[34px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-expense cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </BottomSheet>
      )}

      {/* Add / Edit Expense Sheet */}
      {activeTrip && (
        <ExpenseSheet
          open={expenseSheetOpen}
          onClose={() => setExpenseSheetOpen(false)}
          trip={activeTrip}
          members={safeMembers}
          editingExpense={editingExpense}
        />
      )}

      {/* Push-to-Udhaar Toast */}
      {pushToast && (
        <div className="fixed bottom-24 md:bottom-6 right-4 z-40 rounded-xl bg-ink text-surface px-4 py-2.5 text-xs font-semibold shadow-lg flex items-center gap-3">
          <span>{pushToast}</span>
          <button
            type="button"
            onClick={() => {
              setPushToast(null);
              setActiveTab("debt");
            }}
            className="underline text-accent cursor-pointer"
          >
            Open Udhaar
          </button>
        </div>
      )}

      {/* Push Unpaid Due to Udhaar Confirmation Sheet */}
      {activeTrip && (
        <BottomSheet
          open={pushTarget !== null}
          onClose={() => setPushTarget(null)}
          title="Push Unpaid Due to Udhaar"
          description={
            pushTarget
              ? `${pushTarget.fromName} → ${pushTarget.toName}`
              : undefined
          }
        >
          {pushTarget && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-canvas border border-border p-3.5 text-center">
                <p className="text-xs text-ink-muted">Settlement Amount</p>
                <PrivacyAmount
                  paise={pushTarget.amount}
                  className="text-xl font-bold text-accent mt-0.5"
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink-muted">
                  Record in your Udhaar Ledger as:
                </span>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={() => setPushDirection("receive")}
                    className={cn(
                      "min-h-[44px] px-3.5 rounded-xl border text-left text-xs font-semibold cursor-pointer",
                      pushDirection === "receive"
                        ? "bg-income/12 border-income text-income"
                        : "bg-canvas border-border text-ink"
                    )}
                  >
                    To Receive from {pushTarget.fromName} (they owe you)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPushDirection("pay")}
                    className={cn(
                      "min-h-[44px] px-3.5 rounded-xl border text-left text-xs font-semibold cursor-pointer",
                      pushDirection === "pay"
                        ? "bg-expense/12 border-expense text-expense"
                        : "bg-canvas border-border text-ink"
                    )}
                  >
                    To Pay to {pushTarget.toName} (you owe them)
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  const counterpartyId =
                    pushDirection === "receive"
                      ? pushTarget.fromId
                      : pushTarget.toId;
                  const counterpartyName =
                    pushDirection === "receive"
                      ? pushTarget.fromName
                      : pushTarget.toName;
                  const member = safeMembers.find(
                    (m) => m.id === counterpartyId
                  );

                  const res = await pushTripTransferToUdhaar({
                    trip: activeTrip,
                    transfer: pushTarget,
                    direction: pushDirection,
                    counterpartyMember: member,
                    counterpartyName,
                  });

                  setPushTarget(null);
                  setPushToast(
                    res.status === "already_exists"
                      ? `Already in Udhaar for ${res.contactName}`
                      : res.status === "updated"
                        ? `Updated Udhaar entry for ${res.contactName}`
                        : `Pushed to Udhaar for ${res.contactName}`
                  );
                  window.setTimeout(() => setPushToast(null), 4000);
                }}
                className="w-full min-h-[46px] rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer"
              >
                Confirm Push to Udhaar
              </button>
            </div>
          )}
        </BottomSheet>
      )}
    </section>
  );
}