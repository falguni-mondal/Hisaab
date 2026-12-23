"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import gsap from "gsap";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  Archive,
  BookOpen,
  Calendar,
  CheckCheck,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Filter,
  Globe,
  Hash,
  History,
  ListOrdered,
  Plus,
  Receipt,
  Search,
  Import,
  Sparkles,
  Trash2,
  Users,
  Zap,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  SettlePartialSheet,
  type SettlePartialItem,
} from "@/components/ui/settle-partial-sheet";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { formatCurrency } from "@/lib/money";
import { useWorkspaceStore } from "@/stores/workspace-store";
import {
  BOOK_TYPE_CONFIG,
  BOOK_TYPES_LIST,
  BOOKS_UI_COPY,
  buildChandaWhatsAppUrl,
  computeBookSummary,
  generateNextReceiptNo,
  getEntryDue,
  getEntryStatus,
  getLocalizedBookMeta,
  hasSerialGaps,
  resolveBookColumns,
  resolveBookFeatures,
  type ReceiptLang,
} from "@/modules/chanda/book-config";
import {
  exportChandaCsv,
  exportChandaExcel,
  exportChandaPdf,
} from "@/modules/chanda/chanda-exports";
import {
  SortableDesktopRow,
  SortableMobileCard,
} from "@/modules/chanda/sortable-entry-row";
import { RapidCollectSheet } from "@/modules/chanda/rapid-collect-sheet";
import { AuditLogSheet } from "@/modules/chanda/audit-log-sheet";
import { MembershipGrid } from "@/modules/chanda/membership-grid";
import { BookExpensesPanel } from "@/modules/chanda/book-expenses";
import { BookBulkImportSheet } from "@/modules/chanda/book-bulk-import-sheet";
import { YearlyArchive } from "@/modules/chanda/yearly-archive";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type {
  BillingCycle,
  BookType,
  ChandaAuditLog,
  ChandaBook,
  ChandaEntry,
  ChandaExpense,
  ChandaMember,
  ChandaMembershipPayment,
  Paise,
  PaymentMode,
} from "@/types/hisaab";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return isDesktop;
}

export function ChandaModule() {
  const locale = useWorkspaceStore((s) => s.locale);
  const storeActiveBookId = useWorkspaceStore((s) => s.activeBookId);
  const setStoreActiveBookId = useWorkspaceStore((s) => s.setActiveBookId);
  const isDesktop = useIsDesktop();

  // Live Dexie Queries
  const books = useLiveQuery(async () => {
    const all = await getLocalDb().chandaBooks.toArray();
    return all
      .filter((b) => b.deletedAt === null)
      .sort((a, b) => b.year - a.year || b.updatedAt - a.updatedAt);
  }, []);

  const activeBook: ChandaBook | null = useMemo(() => {
    if (!books || books.length === 0) return null;
    return books.find((b) => b.id === storeActiveBookId) ?? books[0];
  }, [books, storeActiveBookId]);

  // Keep workspace store synced so Smart QR Transfer defaults to this book
  useEffect(() => {
    if (activeBook && activeBook.id !== storeActiveBookId) {
      setStoreActiveBookId(activeBook.id);
    }
  }, [activeBook, storeActiveBookId, setStoreActiveBookId]);

  const [selectedYearOverride, setSelectedYearOverride] = useState<
    Record<string, number>
  >({});
  const selectedYear = activeBook
    ? (selectedYearOverride[activeBook.id] ?? activeBook.year)
    : new Date().getFullYear();

  const allBookEntries = useLiveQuery(async () => {
    if (!activeBook) return [] as ChandaEntry[];
    const rows = await getLocalDb()
      .chandaEntries.where("bookId")
      .equals(activeBook.id)
      .toArray();
    return rows
      .filter((e) => e.deletedAt === null)
      .sort((a, b) => a.serialNo - b.serialNo || a.createdAt - b.createdAt);
  }, [activeBook?.id]);

  const members = useLiveQuery(async () => {
    if (!activeBook) return [] as ChandaMember[];
    const rows = await getLocalDb()
      .chandaMembers.where("bookId")
      .equals(activeBook.id)
      .toArray();
    return rows
      .filter((m) => m.deletedAt === null)
      .sort((a, b) => a.serialNo - b.serialNo || a.createdAt - b.createdAt);
  }, [activeBook?.id]);

  const allPayments = useLiveQuery(async () => {
    if (!activeBook) return [] as ChandaMembershipPayment[];
    const rows = await getLocalDb()
      .chandaMembershipPayments.where("bookId")
      .equals(activeBook.id)
      .toArray();
    return rows.filter((p) => p.deletedAt === null);
  }, [activeBook?.id]);

  const auditLogs = useLiveQuery(async () => {
    if (!activeBook) return [] as ChandaAuditLog[];
    const rows = await getLocalDb()
      .chandaAuditLogs.where("bookId")
      .equals(activeBook.id)
      .toArray();
    return rows
      .filter((l) => l.deletedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [activeBook?.id]);

  const allExpenses = useLiveQuery(async () => {
    if (!activeBook) return [] as ChandaExpense[];
    const rows = await getLocalDb()
      .chandaExpenses.where("bookId")
      .equals(activeBook.id)
      .toArray();
    return rows
      .filter((ex) => ex.deletedAt === null)
      .sort((a, b) => a.serialNo - b.serialNo || a.date.localeCompare(b.date));
  }, [activeBook?.id]);

  const expensesByYear = useLiveQuery(async () => {
    if (!activeBook) return {} as Record<number, Paise>;
    const prefix = `chanda_exp:${activeBook.id}:`;
    const metaRows = await getLocalDb()
      .appMeta.where("key")
      .startsWith(prefix)
      .toArray();
    const map: Record<number, Paise> = {};
    for (const row of metaRows) {
      const yr = Number.parseInt(row.key.slice(prefix.length), 10);
      const val = Number.parseInt(row.value, 10);
      if (Number.isFinite(yr) && Number.isFinite(val)) {
        map[yr] = val;
      }
    }
    return map;
  }, [activeBook?.id]);

  // UI State
  const [subTab, setSubTab] = useState<
    "entries" | "membership" | "expenses" | "archive"
  >("entries");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "paid" | "partial" | "unpaid"
  >("all");
  const [receiptLang, setReceiptLangState] = useState<ReceiptLang>(() => {
    if (typeof window === "undefined") return "en";
    const saved = window.localStorage.getItem("hisaab-books-lang");
    return saved === "hi" || saved === "bn" ? saved : "en";
  });
  const setReceiptLang = useCallback((lang: ReceiptLang) => {
    setReceiptLangState(lang);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("hisaab-books-lang", lang);
    }
  }, []);
  const ui = BOOKS_UI_COPY[receiptLang];
  const [collectorName, setCollectorName] = useState("Committee");
  const [exporting, setExporting] = useState<"excel" | "csv" | "pdf" | null>(
    null
  );

  // Sheets
  const [bookSheetOpen, setBookSheetOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<ChandaBook | null>(null);
  const [entrySheetOpen, setEntrySheetOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ChandaEntry | null>(null);
  const [collectTarget, setCollectTarget] = useState<ChandaEntry | null>(null);
  const [collectPaise, setCollectPaise] = useState<Paise>(0);
  const [collectMode, setCollectMode] = useState<PaymentMode>("cash");
  const [rapidOpen, setRapidOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [settlePartialOpen, setSettlePartialOpen] = useState(false);

  // Book Form State (with logical per-book Auto-Serial, Auto-Date & feature toggles)
  const [bookTitle, setBookTitle] = useState("");
  const [bookType, setBookType] = useState<BookType>("chanda");
  const [bookYear, setBookYear] = useState(new Date().getFullYear());
  const [bookCycle, setBookCycle] = useState<BillingCycle>("monthly");
  const [bookDefaultFee, setBookDefaultFee] = useState<Paise>(0);
  const [bookShowSerialNo, setBookShowSerialNo] = useState(true);
  const [bookShowDate, setBookShowDate] = useState(true);
  const [bookEnableMembership, setBookEnableMembership] = useState(true);
  const [bookEnableExpenses, setBookEnableExpenses] = useState(true);
  const [bookError, setBookError] = useState<string | null>(null);

  // Entry Form State (adapts dynamically per bookType via bookMeta.fields)
  const [eName, setEName] = useState("");
  const [ePhone, setEPhone] = useState("");
  const [eTarget, setETarget] = useState<Paise>(0);
  const [ePaid, setEPaid] = useState<Paise>(0);
  const [eDate, setEDate] = useState(() => getLocalIsoDate());
  const [eReceipt, setEReceipt] = useState("");
  const [eMode, setEMode] = useState<PaymentMode>("cash");
  const [eCollector, setECollector] = useState("");
  const [eNote, setENote] = useState("");
  const [eCategory, setECategory] = useState("");
  const [eQuantity, setEQuantity] = useState("");
  const [eUnitPrice, setEUnitPrice] = useState<Paise>(0);
  const [eVendor, setEVendor] = useState("");
  const [ePurchased, setEPurchased] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  const safeAllEntries = allBookEntries ?? [];
  const safeEntries = useMemo(
    () => safeAllEntries.filter((e) => e.year === selectedYear),
    [safeAllEntries, selectedYear]
  );

  const availableYears = useMemo(() => {
    const set = new Set<number>();
    if (activeBook) set.add(activeBook.year);
    for (const e of safeAllEntries) set.add(e.year);
    for (const p of allPayments ?? []) set.add(p.year);
    for (const ex of allExpenses ?? []) set.add(ex.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [activeBook, safeAllEntries, allPayments, allExpenses]);

  const summary = useMemo(() => computeBookSummary(safeEntries), [safeEntries]);
  const bookMeta = useMemo(
    () => getLocalizedBookMeta(activeBook?.bookType ?? "chanda", receiptLang),
    [activeBook?.bookType, receiptLang]
  );
  const bookFeatures = useMemo(
    () =>
      activeBook
        ? resolveBookFeatures(activeBook)
        : { showMembership: false, showExpenses: false, showRapidCollect: false },
    [activeBook]
  );
  const yearExpenseCount = useMemo(
    () => (allExpenses ?? []).filter((ex) => ex.year === selectedYear).length,
    [allExpenses, selectedYear]
  );
  const yearCollectedCombined = useMemo(() => {
    const memberPaid = (allPayments ?? [])
      .filter((p) => p.year === selectedYear)
      .reduce((s, p) => s + p.paidAmount, 0);
    return summary.totalCollected + memberPaid;
  }, [summary.totalCollected, allPayments, selectedYear]);

  // Reset subTab gracefully when switching to a book that doesn't have that tab
  useEffect(() => {
    if (subTab === "membership" && !bookFeatures.showMembership) {
      setSubTab("entries");
    } else if (subTab === "expenses" && !bookFeatures.showExpenses) {
      setSubTab("entries");
    }
  }, [subTab, bookFeatures.showMembership, bookFeatures.showExpenses]);

  const { showSerialNo, showDate } = useMemo(
    () =>
      activeBook
        ? resolveBookColumns(activeBook)
        : { showSerialNo: true, showDate: true },
    [activeBook]
  );

  const serialNeedsRenumber = useMemo(
    () => showSerialNo && safeEntries.length > 0 && hasSerialGaps(safeEntries),
    [showSerialNo, safeEntries]
  );

  // GSAP 100% Goal Celebration
  const summaryCardRef = useRef<HTMLDivElement | null>(null);
  const celebrationLayerRef = useRef<HTMLDivElement | null>(null);
  const prevProgressRef = useRef<{ key: string; pct: number } | null>(null);
  const [celebrating, setCelebrating] = useState(false);

  useEffect(() => {
    if (!activeBook) return;
    const key = `${activeBook.id}:${selectedYear}`;
    const prev = prevProgressRef.current;
    const reached100 =
      prev !== null &&
      prev.key === key &&
      prev.pct < 100 &&
      summary.progressPct >= 100;

    prevProgressRef.current = { key, pct: summary.progressPct };

    if (!reached100) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    setCelebrating(true);
    const ctx = gsap.context(() => {
      if (summaryCardRef.current) {
        gsap.fromTo(
          summaryCardRef.current,
          { scale: 1 },
          {
            scale: 1.018,
            duration: 0.24,
            yoyo: true,
            repeat: 1,
            ease: "power2.out",
          }
        );
      }
      const dots =
        celebrationLayerRef.current?.querySelectorAll(".confetti-dot");
      if (dots && dots.length > 0) {
        gsap.fromTo(
          dots,
          { opacity: 1, scale: 0.4, x: 0, y: 0 },
          {
            opacity: 0,
            scale: 1.25,
            x: (i: number) => (i % 2 === 0 ? 1 : -1) * (35 + (i % 5) * 26),
            y: (i: number) => -(28 + (i % 4) * 22),
            rotation: (i: number) => (i % 2 === 0 ? 140 : -140),
            duration: 1.15,
            stagger: 0.025,
            ease: "power3.out",
            onComplete: () => setCelebrating(false),
          }
        );
      }
    }, summaryCardRef);

    return () => ctx.revert();
  }, [activeBook, selectedYear, summary.progressPct]);

  // Filtering
  const reorderEnabled = search.trim() === "" && statusFilter === "all";
  const visibleEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return safeEntries.filter((entry) => {
      if (statusFilter !== "all") {
        const st = getEntryStatus(entry);
        if (statusFilter === "paid" && st !== "paid" && st !== "overpaid") {
          return false;
        }
        if (statusFilter === "partial" && st !== "partial") return false;
        if (statusFilter === "unpaid" && st !== "unpaid") return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        (entry.phone ?? "").toLowerCase().includes(q) ||
        entry.receiptNo.toLowerCase().includes(q) ||
        entry.collectorName.toLowerCase().includes(q) ||
        entry.note.toLowerCase().includes(q) ||
        String(entry.serialNo).includes(q) ||
        entry.date.includes(q)
      );
    });
  }, [safeEntries, search, statusFilter]);

  const logAudit = useCallback(
    async (action: string, summaryText: string, actor?: string) => {
      if (!activeBook) return;
      const record: ChandaAuditLog = {
        ...createSyncMeta(),
        bookId: activeBook.id,
        action,
        actorName: (actor ?? collectorName).trim() || "Committee",
        summary: summaryText,
      };
      await getLocalDb().chandaAuditLogs.add(record);
    },
    [activeBook, collectorName]
  );

  const partialEntries = useMemo(
    () =>
      safeEntries.filter(
        (e) => e.paidAmount > 0 && e.paidAmount < e.payToAmount
      ),
    [safeEntries]
  );

  const partialSettleItems = useMemo<SettlePartialItem[]>(
    () =>
      partialEntries.map((e) => ({
        id: e.id,
        title: e.name,
        subtitle:
          [
            showSerialNo ? `#${e.serialNo}` : null,
            e.phone || null,
            e.note || null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined,
        originalAmount: e.payToAmount,
        paidAmount: e.paidAmount,
        waivedAmount: e.payToAmount - e.paidAmount,
      })),
    [partialEntries, showSerialNo]
  );

  const handleSettlePartialEntries = async (selectedIds: string[]) => {
    const idSet = new Set(selectedIds);
    const targets = partialEntries.filter((e) => idSet.has(e.id));
    if (targets.length === 0) return;

    const snapshots = targets.map((e) => ({
      id: e.id,
      prevPayTo: e.payToAmount,
      paid: e.paidAmount,
      waived: e.payToAmount - e.paidAmount,
    }));
    const totalWaived = snapshots.reduce((s, x) => s + x.waived, 0);
    const db = getLocalDb();

    await Promise.all(
      snapshots.map((item) =>
        db.chandaEntries.update(item.id, {
          payToAmount: item.paid,
          ...touchSyncMeta(),
        })
      )
    );

    await logAudit(
      "edit_entry",
      `Settled ${snapshots.length} partial ${snapshots.length === 1 ? "entry" : "entries"} as Full Paid (waived ${formatCurrency(totalWaived, { locale })})`
    );

    showToast({
      message: `Marked ${snapshots.length} partial ${snapshots.length === 1 ? "person" : "people"} as Full Paid (waived ${formatCurrency(totalWaived, { locale })})`,
      onUndo: async () => {
        await Promise.all(
          snapshots.map((item) =>
            db.chandaEntries.update(item.id, {
              payToAmount: item.prevPayTo,
              ...touchSyncMeta(),
            })
          )
        );
        await logAudit(
          "edit_entry",
          `Undid partial-to-full settlement for ${snapshots.length} ${snapshots.length === 1 ? "entry" : "entries"}`
        );
      },
    });
  };

  const handleToggleBookColumn = async (
    field: "showSerialNo" | "showDate"
  ) => {
    if (!activeBook) return;
    const nextValue = field === "showSerialNo" ? !showSerialNo : !showDate;
    await getLocalDb().chandaBooks.update(activeBook.id, {
      [field]: nextValue,
      ...touchSyncMeta(),
    });
  };

  const handleSaveYearExpense = useCallback(
    async (year: number, paise: Paise) => {
      if (!activeBook) return;
      const db = getLocalDb();
      const safe = Math.max(0, Math.trunc(paise));
      await db.appMeta.put({
        key: `chanda_exp:${activeBook.id}:${year}`,
        value: String(safe),
        updatedAt: Date.now(),
      });
      if (year === activeBook.year) {
        await db.chandaBooks.update(activeBook.id, {
          linkedEventExpenses: safe,
          ...touchSyncMeta(),
        });
      }
      await logAudit(
        "edit_entry",
        `Updated ${year} event expenses to ${formatCurrency(safe, { locale })}`
      );
    },
    [activeBook, locale, logAudit]
  );

  // @dnd-kit Sensors
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const persistOrder = useCallback(
    async (reordered: ChandaEntry[], reason: string) => {
      const db = getLocalDb();
      const metaTouch = touchSyncMeta();
      await db.transaction("rw", db.chandaEntries, async () => {
        for (let i = 0; i < reordered.length; i++) {
          const nextSerial = i + 1;
          if (reordered[i].serialNo !== nextSerial) {
            await db.chandaEntries.update(reordered[i].id, {
              serialNo: nextSerial,
              ...metaTouch,
            });
          }
        }
      });
      await logAudit("reorder", reason);
    },
    [logAudit]
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    if (!reorderEnabled) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIdx = safeEntries.findIndex((e) => e.id === active.id);
    const newIdx = safeEntries.findIndex((e) => e.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;

    const moved = safeEntries[oldIdx];
    const reordered = arrayMove(safeEntries, oldIdx, newIdx);
    await persistOrder(
      reordered,
      `Moved "${moved.name}" from #${oldIdx + 1} to #${newIdx + 1}`
    );
  };

  const handleMoveBy = async (index: number, delta: -1 | 1) => {
    if (!reorderEnabled) return;
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= safeEntries.length) return;
    const moved = safeEntries[index];
    const reordered = arrayMove(safeEntries, index, targetIdx);
    await persistOrder(
      reordered,
      `Moved "${moved.name}" from #${index + 1} to #${targetIdx + 1}`
    );
  };

  const handleJumpToPosition = async (
    fromIndex: number,
    targetPosition1Based: number
  ) => {
    if (!reorderEnabled || safeEntries.length === 0) return;
    const clampedIdx = Math.max(
      0,
      Math.min(safeEntries.length - 1, Math.floor(targetPosition1Based) - 1)
    );
    if (clampedIdx === fromIndex) return;
    const moved = safeEntries[fromIndex];
    const reordered = arrayMove(safeEntries, fromIndex, clampedIdx);
    await persistOrder(
      reordered,
      `Jumped "${moved.name}" from #${fromIndex + 1} to #${clampedIdx + 1}`
    );
  };

  const handleRenumberSerials = async () => {
    if (safeEntries.length === 0) return;
    await persistOrder(
      safeEntries,
      `Renumbered ${safeEntries.length} entries sequentially (1–${safeEntries.length})`
    );
  };

  // Book CRUD
  const openCreateBook = () => {
    const defaults = BOOK_TYPE_CONFIG.chanda;
    setEditingBook(null);
    setBookTitle("");
    setBookType("chanda");
    setBookYear(new Date().getFullYear());
    setBookCycle("monthly");
    setBookDefaultFee(0);
    setBookShowSerialNo(defaults.defaultShowSerialNo);
    setBookShowDate(defaults.defaultShowDate);
    setBookEnableMembership(defaults.hasMembershipTab);
    setBookEnableExpenses(defaults.hasExpensesTab);
    setBookSheetOpen(true);
  };

  const openEditBook = (book: ChandaBook) => {
    const cols = resolveBookColumns(book);
    const feats = resolveBookFeatures(book);
    setEditingBook(book);
    setBookTitle(book.title);
    setBookType(book.bookType);
    setBookYear(book.year);
    setBookCycle(book.billingCycle);
    setBookDefaultFee(book.defaultFee);
    setBookShowSerialNo(cols.showSerialNo);
    setBookShowDate(cols.showDate);
    setBookEnableMembership(feats.showMembership);
    setBookEnableExpenses(feats.showExpenses);
    setBookSheetOpen(true);
  };

  const handleSelectBookTypeInForm = (nextType: BookType) => {
    setBookType(nextType);
    const defaults = BOOK_TYPE_CONFIG[nextType];
    if (!editingBook) {
      setBookShowSerialNo(defaults.defaultShowSerialNo);
      setBookShowDate(defaults.defaultShowDate);
    }
    setBookEnableMembership(defaults.hasMembershipTab);
    setBookEnableExpenses(defaults.hasExpensesTab);
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = bookTitle.trim();
    if (!title) {
      setBookError("Enter a book title before saving.");
      return;
    }
    setBookError(null);
    const db = getLocalDb();
    const allowOptionalFlags = bookType === "custom";
    const resolvedMembership = allowOptionalFlags
      ? bookEnableMembership
      : BOOK_TYPE_CONFIG[bookType].hasMembershipTab;
    const resolvedExpenses = allowOptionalFlags
      ? bookEnableExpenses
      : BOOK_TYPE_CONFIG[bookType].hasExpensesTab;

    if (editingBook) {
      await db.chandaBooks.update(editingBook.id, {
        title,
        bookType,
        year: bookYear,
        billingCycle: bookCycle,
        defaultFee: bookDefaultFee,
        showSerialNo: bookShowSerialNo,
        showDate: bookShowDate,
        enableMembership: resolvedMembership,
        enableExpenses: resolvedExpenses,
        ...touchSyncMeta(),
      });
    } else {
      const created: ChandaBook = {
        ...createSyncMeta(),
        title,
        bookType,
        year: bookYear,
        billingCycle: bookCycle,
        defaultFee: bookDefaultFee,
        linkedEventExpenses: 0,
        publicShareId: null,
        showSerialNo: bookShowSerialNo,
        showDate: bookShowDate,
        enableMembership: resolvedMembership,
        enableExpenses: resolvedExpenses,
      };
      await db.chandaBooks.add(created);
      await db.chandaAuditLogs.add({
        ...createSyncMeta(),
        bookId: created.id,
        action: "create_book",
        actorName: collectorName.trim() || "Committee",
        summary: `Created ${BOOK_TYPE_CONFIG[bookType].label} "${title}" (${bookYear})`,
      });
      setStoreActiveBookId(created.id);
    }
    setBookSheetOpen(false);
  };

  const handleDeleteBook = async (book: ChandaBook) => {
    const ok = await confirmAction({
      title: `Delete "${book.title}"?`,
      message: "This hides the book and its entries from your active list.",
      confirmLabel: "Delete Book",
      destructive: true,
    });
    if (!ok) return;
    await softDeleteRecord(getLocalDb().chandaBooks, book.id);
    setStoreActiveBookId(null);
    showToast({
      message: `Deleted "${book.title}"`,
      onUndo: () => restoreSoftDeletedRecord(getLocalDb().chandaBooks, book.id),
    });
  };

  // Entry CRUD
  const openAddEntry = () => {
    if (!activeBook) return;
    const bookForYear = { ...activeBook, year: selectedYear };
    const defaultCat = BOOK_TYPE_CONFIG[activeBook.bookType].fields.categories[0] ?? "";
    setEditingEntry(null);
    setEName("");
    setEPhone("");
    setETarget(activeBook.defaultFee || 0);
    setEPaid(0);
    setEDate(getLocalIsoDate());
    setEReceipt(generateNextReceiptNo(bookForYear, safeEntries));
    setEMode("cash");
    setECollector(collectorName);
    setENote("");
    setECategory(defaultCat);
    setEQuantity("");
    setEUnitPrice(0);
    setEVendor("");
    setEPurchased(false);
    setEntryError(null);
    setEntrySheetOpen(true);
  };

  const openEditEntry = (entry: ChandaEntry) => {
    setEditingEntry(entry);
    setEName(entry.name);
    setEPhone(entry.phone ?? "");
    setETarget(entry.payToAmount);
    setEPaid(entry.paidAmount);
    setEDate(entry.date);
    setEReceipt(entry.receiptNo);
    setEMode(entry.paymentMode);
    setECollector(entry.collectorName);
    setENote(entry.note);
    setECategory(entry.category ?? "");
    setEQuantity(entry.quantity ?? "");
    setEUnitPrice(entry.unitPrice ?? 0);
    setEVendor(entry.vendorName ?? "");
    setEPurchased(Boolean(entry.purchased));
    setEntryError(null);
    setEntrySheetOpen(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook) return;
    if (!eName.trim()) {
      setEntryError(`Enter a ${bookMeta.entryLabel.toLowerCase()} name.`);
      return;
    }
    setEntryError(null);
    const db = getLocalDb();
    const fields = BOOK_TYPE_CONFIG[activeBook.bookType].fields;
    const actor = fields.showCollector
      ? eCollector.trim() || collectorName.trim() || "Committee"
      : "";
    const resolvedDate = eDate || getLocalIsoDate();
    const resolvedPaid =
      fields.showPurchasedToggle && ePurchased && ePaid === 0 && eTarget > 0
        ? eTarget
        : ePaid;

    const smartExtras = {
      category: fields.showCategory && eCategory.trim() ? eCategory.trim() : undefined,
      quantity: fields.showQuantity && eQuantity.trim() ? eQuantity.trim() : undefined,
      unitPrice: fields.showUnitPrice && eUnitPrice > 0 ? eUnitPrice : undefined,
      vendorName: fields.showVendor && eVendor.trim() ? eVendor.trim() : undefined,
      purchased: fields.showPurchasedToggle ? ePurchased : undefined,
    };

    if (editingEntry) {
      await db.chandaEntries.update(editingEntry.id, {
        name: eName.trim(),
        phone: fields.showPhone ? ePhone.trim() || undefined : undefined,
        payToAmount: eTarget,
        paidAmount: resolvedPaid,
        date: resolvedDate,
        receiptNo: eReceipt.trim(),
        paymentMode: eMode,
        collectorName: actor,
        note: eNote.trim(),
        ...smartExtras,
        ...touchSyncMeta(),
      });
      await logAudit(
        "edit_entry",
        `Updated "${eName.trim()}" (${bookMeta.targetLabel}: ${formatCurrency(eTarget, { locale })}, ${bookMeta.paidLabel}: ${formatCurrency(resolvedPaid, { locale })})`,
        actor || collectorName
      );
    } else {
      const maxSerial = safeEntries.reduce(
        (acc, item) => Math.max(acc, item.serialNo || 0),
        0
      );
      const nextEntry: ChandaEntry = {
        ...createSyncMeta(),
        bookId: activeBook.id,
        year: selectedYear,
        serialNo: maxSerial + 1,
        name: eName.trim(),
        phone: fields.showPhone ? ePhone.trim() || undefined : undefined,
        payToAmount: eTarget,
        paidAmount: resolvedPaid,
        date: resolvedDate,
        receiptNo: eReceipt.trim(),
        paymentMode: eMode,
        collectorName: actor,
        note: eNote.trim(),
        ...smartExtras,
      };
      await db.chandaEntries.add(nextEntry);
      await logAudit(
        "add_entry",
        `Added "${nextEntry.name}" (${bookMeta.targetLabel}: ${formatCurrency(eTarget, { locale })}, ${bookMeta.paidLabel}: ${formatCurrency(resolvedPaid, { locale })})`,
        actor || collectorName
      );
    }
    setEntrySheetOpen(false);
  };

  const handleDeleteEntry = async (entry: ChandaEntry) => {
    await softDeleteRecord(getLocalDb().chandaEntries, entry.id);
    await logAudit("delete_entry", `Removed "${entry.name}" (#${entry.serialNo})`);
    showToast({
      message: `Removed "${entry.name}"`,
      onUndo: () =>
        restoreSoftDeletedRecord(getLocalDb().chandaEntries, entry.id),
    });
  };

  const handleOpenQuickCollect = (entry: ChandaEntry) => {
    setCollectTarget(entry);
    setCollectPaise(getEntryDue(entry));
    setCollectMode(entry.paymentMode || "cash");
  };

  const handleConfirmQuickCollect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook || !collectTarget || collectPaise <= 0) return;
    const db = getLocalDb();
    const today = getLocalIsoDate();
    const bookForYear = { ...activeBook, year: selectedYear };
    const receiptNo =
      collectTarget.receiptNo ||
      generateNextReceiptNo(bookForYear, safeEntries);
    const actor = collectorName.trim() || "Committee";

    await db.chandaEntries.update(collectTarget.id, {
      paidAmount: collectTarget.paidAmount + collectPaise,
      date: today,
      paymentMode: collectMode,
      collectorName: actor,
      receiptNo,
      ...touchSyncMeta(),
    });
    await logAudit(
      "collect",
      `Collected ${formatCurrency(collectPaise, { locale })} from ${collectTarget.name} (${receiptNo}, ${collectMode.toUpperCase()})`,
      actor
    );
    setCollectTarget(null);
  };

  const handleWhatsAppReceipt = (entry: ChandaEntry) => {
    if (!activeBook) return;
    const url = buildChandaWhatsAppUrl({
      book: { ...activeBook, year: selectedYear },
      entry,
      lang: receiptLang,
      locale,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleExport = async (kind: "excel" | "csv" | "pdf") => {
    if (!activeBook) return;
    const bookForYear = { ...activeBook, year: selectedYear };
    setExporting(kind);
    try {
      if (kind === "excel") {
        await exportChandaExcel(bookForYear, safeEntries);
      } else if (kind === "csv") {
        await exportChandaCsv(bookForYear, safeEntries);
      } else {
        await exportChandaPdf(bookForYear, safeEntries, locale);
      }
    } catch (err) {
      showToast({
        message:
          err instanceof Error
            ? err.message
            : `Failed to export ${kind.toUpperCase()} file.`,
      });
    } finally {
      setExporting(null);
    }
  };

  return (
    <section className="space-y-4">
      {/* Top Book Selector & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="font-display text-2xl font-bold text-ink">
            {ui.pageTitle}
          </h1>
          {activeBook && (
            <span
              title={activeBook.title}
              className="rounded-full bg-accent/12 px-2.5 py-0.5 text-xs font-semibold text-accent max-w-[200px] sm:max-w-xs truncate"
            >
              {activeBook.title}
            </span>
          )}
          {activeBook && availableYears.length > 1 ? (
            <select
              value={selectedYear}
              onChange={(e) =>
                setSelectedYearOverride((prev) => ({
                  ...prev,
                  [activeBook.id]: Number.parseInt(e.target.value, 10),
                }))
              }
              aria-label="Select year"
              className="min-h-[32px] rounded-full bg-surface border border-border px-3 font-mono text-xs font-semibold text-ink"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          ) : (
            activeBook && (
              <span className="font-mono text-xs font-semibold text-ink-muted">
                {selectedYear}
              </span>
            )
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeBook && (
            <>
              {bookFeatures.showRapidCollect && (
                <button
                  type="button"
                  onClick={() => setRapidOpen(true)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs hover:opacity-95 cursor-pointer"
                >
                  <Zap className="h-4 w-4" />
                  {ui.rapidCollect}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAuditOpen(true)}
                className="min-h-[42px] px-3 rounded-xl bg-surface border border-border text-xs font-medium text-ink hover:bg-canvas flex items-center gap-1.5 cursor-pointer"
              >
                <History className="h-4 w-4 text-ink-muted" />
                {ui.audit} ({auditLogs?.length ?? 0})
              </button>
            </>
          )}
          <CustomDropdown
            label="Books"
            icon={<BookOpen className="h-3.5 w-3.5 text-accent" />}
            badge={books?.length ?? 0}
            align="right"
            items={[
              ...(books ?? []).map((b) => ({
                id: b.id,
                label: b.title,
                sublabel: `${b.year}`,
                icon: <BookOpen className="h-3.5 w-3.5 text-ink-muted" />,
                selected: activeBook?.id === b.id,
                onSelect: () => setStoreActiveBookId(b.id),
              })),
              {
                id: "new-book",
                label: ui.newBook,
                icon: <Plus className="h-3.5 w-3.5 text-accent" />,
                dividerBefore: (books?.length ?? 0) > 0,
                onSelect: openCreateBook,
              },
            ]}
          />
        </div>
      </div>

      {/* Empty State */}
      {books && books.length === 0 && (
        <div className="rounded-3xl bg-surface border border-border p-8 text-center space-y-4">
          <div className="h-12 w-12 rounded-2xl bg-accent/12 text-accent flex items-center justify-center mx-auto">
            <BookOpen className="h-6 w-6" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="font-display text-lg font-bold text-ink">
              {ui.emptyTitle}
            </h2>
            <p className="text-xs text-ink-muted">{ui.emptyDesc}</p>
          </div>
          <button
            type="button"
            onClick={openCreateBook}
            className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            {ui.createFirstBook}
          </button>
        </div>
      )}

      {activeBook && (
        <>
          {/* Dynamic Sub-Navigation: only show tabs that logically fit the book type */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex flex-wrap rounded-xl bg-surface border border-border p-1 gap-0.5">
              <button
                type="button"
                onClick={() => setSubTab("entries")}
                className={cn(
                  "min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                  subTab === "entries"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {bookMeta.shortLabel} ({safeEntries.length})
              </button>
              {bookFeatures.showMembership && (
                <button
                  type="button"
                  onClick={() => setSubTab("membership")}
                  className={cn(
                    "min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                    subTab === "membership"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Users className="h-3.5 w-3.5" />
                  {ui.membership} ({members?.length ?? 0})
                </button>
              )}
              {bookFeatures.showExpenses && (
                <button
                  type="button"
                  onClick={() => setSubTab("expenses")}
                  className={cn(
                    "min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                    subTab === "expenses"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Receipt className="h-3.5 w-3.5" />
                  Expenses ({yearExpenseCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSubTab("archive")}
                className={cn(
                  "min-h-[36px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                  subTab === "archive"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <Archive className="h-3.5 w-3.5" />
                {ui.archive} ({availableYears.length})
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {subTab === "entries" && partialEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSettlePartialOpen(true)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-income/12 border border-income/30 text-[11px] font-semibold text-income hover:bg-income/20 flex items-center gap-1.5 cursor-pointer transition-colors"
                  title="Convert selected partial payments to Full Paid by matching pledge to paid amount"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span>Settle Partial ({partialEntries.length})</span>
                </button>
              )}
              <CustomDropdown
                label="Language"
                icon={<Globe className="h-3.5 w-3.5 text-accent" />}
                size="sm"
                items={[
                  {
                    id: "en",
                    label: "English",
                    selected: receiptLang === "en",
                    onSelect: () => setReceiptLang("en"),
                  },
                  {
                    id: "hi",
                    label: "हिन्दी (Hindi)",
                    selected: receiptLang === "hi",
                    onSelect: () => setReceiptLang("hi"),
                  },
                  {
                    id: "bn",
                    label: "বাংলা (Bengali)",
                    selected: receiptLang === "bn",
                    onSelect: () => setReceiptLang("bn"),
                  },
                ]}
              />

              <CustomDropdown
                label={exporting ? "Exporting..." : "Export"}
                icon={<Download className="h-3.5 w-3.5 text-accent" />}
                size="sm"
                align="right"
                disabled={exporting !== null}
                items={[
                  {
                    id: "excel",
                    label: "Excel (.xlsx)",
                    icon: <FileSpreadsheet className="h-3.5 w-3.5 text-income" />,
                    onSelect: () => void handleExport("excel"),
                  },
                  {
                    id: "csv",
                    label: "CSV (.csv)",
                    icon: <FileDown className="h-3.5 w-3.5 text-accent" />,
                    onSelect: () => void handleExport("csv"),
                  },
                  {
                    id: "pdf",
                    label: "PDF Report",
                    icon: <FileText className="h-3.5 w-3.5 text-expense" />,
                    onSelect: () => void handleExport("pdf"),
                  },
                  {
                    id: "bulk-import",
                    label: "Bulk Import CSV / Paste",
                    icon: <Import className="h-3.5 w-3.5 text-accent" />,
                    dividerBefore: true,
                    onSelect: () => setBulkImportOpen(true),
                  },
                ]}
              />

              <button
                type="button"
                onClick={() => openEditBook(activeBook)}
                className="min-h-[34px] px-2.5 rounded-lg bg-surface border border-border text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                {ui.settings}
              </button>
            </div>
          </div>

          {subTab === "membership" && bookFeatures.showMembership ? (
            <MembershipGrid
              book={activeBook}
              year={selectedYear}
              members={members ?? []}
              payments={allPayments ?? []}
              ledgerEntries={safeEntries}
              collectorName={collectorName}
              receiptLang={receiptLang}
              locale={locale}
              onLogAudit={logAudit}
            />
          ) : subTab === "expenses" && bookFeatures.showExpenses ? (
            <BookExpensesPanel
              book={activeBook}
              year={selectedYear}
              expenses={allExpenses ?? []}
              collectedTotal={yearCollectedCombined}
              locale={locale}
              onLogAudit={logAudit}
            />
          ) : subTab === "archive" ? (
            <YearlyArchive
              book={activeBook}
              allEntries={safeAllEntries}
              members={members ?? []}
              allPayments={allPayments ?? []}
              allExpenses={allExpenses ?? []}
              expensesByYear={expensesByYear ?? {}}
              onSaveYearExpense={handleSaveYearExpense}
              onYearRolledOver={(newYear) => {
                setSelectedYearOverride((prev) => ({
                  ...prev,
                  [activeBook.id]: newYear,
                }));
                setSubTab("entries");
              }}
              onSelectBook={(bookId, year) => {
                setStoreActiveBookId(bookId);
                if (year) {
                  setSelectedYearOverride((prev) => ({
                    ...prev,
                    [bookId]: year,
                  }));
                }
                setSubTab("entries");
              }}
              onLogAudit={logAudit}
            />
          ) : (
            <>
              {/* Pinned Dual-Average Summary Bar */}
              <div
                ref={summaryCardRef}
                className="relative overflow-hidden rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-3"
              >
                {celebrating && (
                  <div
                    ref={celebrationLayerRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    {Array.from({ length: 14 }).map((_, i) => (
                      <span
                        key={i}
                        className={cn(
                          "confetti-dot absolute h-2.5 w-2.5 rounded-full",
                          i % 3 === 0
                            ? "bg-accent"
                            : i % 3 === 1
                              ? "bg-income"
                              : "bg-warning"
                        )}
                      />
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                    <div className="text-[11px] text-ink-muted truncate">
                      {ui.totalPrefix} {bookMeta.targetLabel}
                    </div>
                    <PrivacyAmount
                      paise={summary.totalTarget}
                      omitZeroPaise
                      className="text-sm sm:text-base font-bold text-ink mt-0.5 block truncate"
                    />
                  </div>
                  <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                    <div className="text-[11px] text-ink-muted truncate">
                      {ui.totalPrefix} {bookMeta.paidLabel}
                    </div>
                    <PrivacyAmount
                      paise={summary.totalCollected}
                      omitZeroPaise
                      className="text-sm sm:text-base font-bold text-income mt-0.5 block truncate"
                    />
                  </div>
                  <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                    <div className="text-[11px] text-ink-muted truncate">
                      {ui.totalPrefix} {bookMeta.dueLabel}
                    </div>
                    <PrivacyAmount
                      paise={summary.totalDue}
                      omitZeroPaise
                      className="text-sm sm:text-base font-bold text-expense mt-0.5 block truncate"
                    />
                  </div>
                  <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                    <div className="text-[11px] text-ink-muted truncate">
                      {ui.realizedAvg} ({summary.paidCount} {ui.paidCountSuffix})
                    </div>
                    <PrivacyAmount
                      paise={summary.realizedAverage}
                      omitZeroPaise
                      className="text-sm sm:text-base font-bold text-accent mt-0.5 block truncate"
                    />
                  </div>
                  <div className="col-span-2 md:col-span-1 rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
                    <div className="text-[11px] text-ink-muted truncate">
                      {ui.expectedAvg} ({summary.totalEntries} {ui.listedCountSuffix})
                    </div>
                    <PrivacyAmount
                      paise={summary.expectedAverage}
                      omitZeroPaise
                      className="text-sm sm:text-base font-bold text-ink mt-0.5 block truncate"
                    />
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-muted flex items-center gap-1.5">
                      {summary.progressPct >= 100 && (
                        <Sparkles className="h-3.5 w-3.5 text-income" />
                      )}
                      {summary.paidCount} {ui.ofWord} {summary.totalEntries} {ui.paidCountSuffix}
                      {summary.totalExtra > 0 && (
                        <span className="text-income font-medium">
                          · +
                          <PrivacyAmount
                            paise={summary.totalExtra}
                            omitZeroPaise
                          />{" "}
                          {ui.extraWord}
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        "font-mono font-bold",
                        summary.progressPct >= 100
                          ? "text-income"
                          : "text-accent"
                      )}
                    >
                      {summary.progressPct}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-canvas overflow-hidden">
                    <div
                      style={{ width: `${summary.barPct}%` }}
                      className={cn(
                        "h-full rounded-full transition-[width] duration-300",
                        summary.progressPct >= 100 ? "bg-income" : "bg-accent"
                      )}
                    />
                  </div>
                </div>
              </div>

              {/* Search, Status Filter & Add Entry Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={`${ui.searchPrefix} ${bookMeta.entryLabel}, ${ui.searchSuffix}`}
                    className="w-full min-h-[44px] rounded-xl bg-surface border border-border pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <CustomDropdown
                    label="Filter"
                    icon={<Filter className="h-3.5 w-3.5 text-accent" />}
                    activeDot={statusFilter !== "all"}
                    align="right"
                    items={[
                      {
                        id: "all",
                        label: ui.all,
                        selected: statusFilter === "all",
                        onSelect: () => setStatusFilter("all"),
                      },
                      {
                        id: "paid",
                        label: ui.paid,
                        selected: statusFilter === "paid",
                        onSelect: () => setStatusFilter("paid"),
                      },
                      {
                        id: "partial",
                        label: ui.partial,
                        selected: statusFilter === "partial",
                        onSelect: () => setStatusFilter("partial"),
                      },
                      {
                        id: "unpaid",
                        label: ui.unpaid,
                        selected: statusFilter === "unpaid",
                        onSelect: () => setStatusFilter("unpaid"),
                      },
                    ]}
                  />

                  <button
                    type="button"
                    onClick={openAddEntry}
                    className="shrink-0 min-h-[42px] px-4 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {ui.addEntry}
                  </button>
                </div>
              </div>

              {statusFilter !== "all" && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-full bg-accent/12 border border-accent/30 text-accent text-xs font-semibold hover:bg-accent/20 transition-colors cursor-pointer"
                  >
                    <span>
                      Filter:{" "}
                      {statusFilter === "paid"
                        ? ui.paid
                        : statusFilter === "partial"
                          ? ui.partial
                          : ui.unpaid}
                    </span>
                    <span aria-hidden="true">×</span>
                  </button>
                </div>
              )}

              {/* Per-Book Logical Column Controls (Auto-Serial # & Auto-Date) */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-medium text-ink-muted mr-0.5">
                    {ui.columns}
                  </span>
                  <button
                    type="button"
                    aria-pressed={showSerialNo}
                    onClick={() => void handleToggleBookColumn("showSerialNo")}
                    className={cn(
                      "min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer",
                      showSerialNo
                        ? "border-accent/40 bg-accent/10 text-accent"
                        : "border-border bg-surface text-ink-muted hover:text-ink"
                    )}
                  >
                    <Hash className="h-3 w-3" />
                    {ui.autoSerial}
                  </button>
                  <button
                    type="button"
                    aria-pressed={showDate}
                    onClick={() => void handleToggleBookColumn("showDate")}
                    className={cn(
                      "min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer",
                      showDate
                        ? "border-accent/40 bg-accent/10 text-accent"
                        : "border-border bg-surface text-ink-muted hover:text-ink"
                    )}
                  >
                    <Calendar className="h-3 w-3" />
                    {ui.autoDate}
                  </button>
                  {serialNeedsRenumber && (
                    <button
                      type="button"
                      onClick={() => void handleRenumberSerials()}
                      title="Close gaps in serial numbers (1 to N)"
                      className="min-h-[32px] px-2.5 rounded-lg border border-warning/40 bg-warning/10 text-warning text-[11px] font-semibold flex items-center gap-1 hover:bg-warning/15 transition-colors cursor-pointer"
                    >
                      <ListOrdered className="h-3 w-3" />
                      {ui.renumber} 1–{safeEntries.length}
                    </button>
                  )}
                </div>

                {!reorderEnabled && safeEntries.length > 1 && (
                  <p className="text-[11px] text-ink-muted">
                    {ui.filteredHint}
                  </p>
                )}
              </div>

              {/* Entries List */}
              {visibleEntries.length === 0 ? (
                <div className="rounded-2xl bg-surface border border-dashed border-border p-10 text-center space-y-3">
                  <p className="text-sm font-medium text-ink">
                    {safeEntries.length === 0
                      ? `${ui.noEntriesPrefix} "${activeBook.title}" (${selectedYear}) ${ui.noEntriesSuffix}`.trim()
                      : ui.noFilterMatch}
                  </p>
                  {safeEntries.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      {ui.startRecordingHint}
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setStatusFilter("all");
                      }}
                      className="min-h-[40px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink hover:border-accent/50 transition-colors cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(ev) => void handleDragEnd(ev)}
                >
                  <SortableContext
                    items={visibleEntries.map((e) => e.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {isDesktop ? (
                      <div className="rounded-2xl bg-surface border border-border overflow-hidden shadow-xs">
                        <div data-lenis-prevent="" className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="border-b border-border bg-canvas/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                                <th className="py-3 pl-3 pr-2">
                                  {showSerialNo ? "#" : ""}
                                </th>
                                <th className="py-3 px-2">
                                  {bookMeta.entryLabel}
                                </th>
                                <th className="py-3 px-2 text-right">
                                  {bookMeta.targetLabel}
                                </th>
                                <th className="py-3 px-2 text-right">
                                  {bookMeta.paidLabel}
                                </th>
                                <th className="py-3 px-2 text-right">
                                  {bookMeta.dueLabel}
                                </th>
                                <th className="py-3 px-2">
                                  {bookMeta.refLabel}
                                </th>
                                {showDate && (
                                  <th className="py-3 px-2 text-right">{ui.dateCol}</th>
                                )}
                                <th className="py-3 pl-2 pr-3 text-right">
                                  {ui.actionsCol}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleEntries.map((entry, idx) => (
                                <SortableDesktopRow
                                  key={entry.id}
                                  entry={entry}
                                  index={idx}
                                  totalCount={visibleEntries.length}
                                  bookMeta={bookMeta}
                                  showSerialNo={showSerialNo}
                                  showDate={showDate}
                                  reorderEnabled={reorderEnabled}
                                  onQuickCollect={handleOpenQuickCollect}
                                  onWhatsApp={handleWhatsAppReceipt}
                                  onEdit={openEditEntry}
                                  onDelete={(row) =>
                                    void handleDeleteEntry(row)
                                  }
                                  onMoveBy={(i, d) => void handleMoveBy(i, d)}
                                  onJumpToPosition={(from, pos) =>
                                    void handleJumpToPosition(from, pos)
                                  }
                                />
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {visibleEntries.map((entry, idx) => (
                          <SortableMobileCard
                            key={entry.id}
                            entry={entry}
                            index={idx}
                            totalCount={visibleEntries.length}
                            bookMeta={bookMeta}
                            showSerialNo={showSerialNo}
                            showDate={showDate}
                            reorderEnabled={reorderEnabled}
                            onQuickCollect={handleOpenQuickCollect}
                            onWhatsApp={handleWhatsAppReceipt}
                            onEdit={openEditEntry}
                            onDelete={(row) => void handleDeleteEntry(row)}
                            onMoveBy={(i, d) => void handleMoveBy(i, d)}
                            onJumpToPosition={(from, pos) =>
                              void handleJumpToPosition(from, pos)
                            }
                          />
                        ))}
                      </div>
                    )}
                  </SortableContext>
                </DndContext>
              )}
            </>
          )}
        </>
      )}

      {/* Create / Edit Book Sheet */}
      <BottomSheet
        open={bookSheetOpen}
        onClose={() => setBookSheetOpen(false)}
        title={editingBook ? "Book Settings" : "Create New Book"}
        description="Choose a dynamic book type — columns and labels adapt automatically."
      >
        <form onSubmit={(e) => void handleSaveBook(e)} className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ink-muted">
              Book Type
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {BOOK_TYPES_LIST.map((bt) => (
                <button
                  key={bt.type}
                  type="button"
                  onClick={() => handleSelectBookTypeInForm(bt.type)}
                  className={cn(
                    "text-left rounded-xl border p-2.5 transition-colors cursor-pointer",
                    bookType === bt.type
                      ? "border-accent bg-accent/10"
                      : "border-border bg-canvas hover:border-accent/50"
                  )}
                >
                  <div className="text-xs font-semibold text-ink">
                    {bt.label}
                  </div>
                  <div className="text-[11px] text-ink-muted mt-0.5">
                    {bt.description}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Book Title *
            </span>
            <input
              type="text"
              required
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder="e.g. Durga Puja Chanda 2026"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Year</span>
              <input
                type="number"
                inputMode="numeric"
                min={2000}
                max={2100}
                value={bookYear}
                onChange={(e) =>
                  setBookYear(
                    Number.parseInt(e.target.value, 10) ||
                      new Date().getFullYear()
                  )
                }
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 font-mono text-sm text-ink"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Default Target / Fee
              </span>
              <MoneyInput
                valuePaise={bookDefaultFee}
                onChangePaise={setBookDefaultFee}
              />
            </label>
          </div>

          {/* Billing Cycle (ONLY for books that have Membership enabled) */}
          {(bookType === "custom"
            ? bookEnableMembership
            : BOOK_TYPE_CONFIG[bookType].hasMembershipTab) && (
            <div className="rounded-2xl border border-border bg-canvas p-3 space-y-2">
              <span className="text-xs font-semibold text-ink">
                Default Member Billing Cycle
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {(["monthly", "quarterly", "yearly", "fixed"] as const).map(
                  (cycle) => (
                    <button
                      key={cycle}
                      type="button"
                      onClick={() => setBookCycle(cycle)}
                      className={cn(
                        "min-h-[38px] rounded-xl text-xs font-semibold capitalize border transition-colors cursor-pointer",
                        bookCycle === cycle
                          ? "bg-accent border-accent text-white"
                          : "bg-surface border-border text-ink-muted hover:text-ink"
                      )}
                    >
                      {cycle}
                    </button>
                  )
                )}
              </div>
              <p className="text-[11px] text-ink-muted">
                Choose <strong>Fixed</strong> if members pay one lump-sum amount instead of monthly/quarterly/yearly installments.
              </p>
            </div>
          )}

          {/* Optional Modules (only exposed for Custom books) */}
          {bookType === "custom" && (
            <div className="rounded-2xl border border-border bg-canvas p-3 space-y-2">
              <span className="text-xs font-semibold text-ink">
                Optional Sub-Sections
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookEnableMembership}
                    onChange={(e) => setBookEnableMembership(e.target.checked)}
                    className="h-4 w-4 accent-[var(--color-accent)]"
                  />
                  <div>
                    <p className="font-semibold text-ink">Membership Grid</p>
                    <p className="text-[11px] text-ink-muted">
                      Track member fees
                    </p>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookEnableExpenses}
                    onChange={(e) => setBookEnableExpenses(e.target.checked)}
                    className="h-4 w-4 accent-[var(--color-accent)]"
                  />
                  <div>
                    <p className="font-semibold text-ink">Expenses Tab</p>
                    <p className="text-[11px] text-ink-muted">
                      Log bills &amp; payouts
                    </p>
                  </div>
                </label>
              </div>
            </div>
          )}

          {/* Per-Book Logical Column Toggles */}
          <div className="rounded-2xl border border-border bg-canvas p-3 space-y-2">
            <span className="text-xs font-semibold text-ink">
              Auto-Columns (synced with PDF, Excel &amp; CSV)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={bookShowSerialNo}
                  onChange={(e) => setBookShowSerialNo(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
                <div>
                  <p className="font-semibold text-ink">Auto-Serial (#)</p>
                  <p className="text-[11px] text-ink-muted">
                    Sequential row numbers
                  </p>
                </div>
              </label>

              <label className="flex items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={bookShowDate}
                  onChange={(e) => setBookShowDate(e.target.checked)}
                  className="h-4 w-4 accent-[var(--color-accent)]"
                />
                <div>
                  <p className="font-semibold text-ink">Auto-Date</p>
                  <p className="text-[11px] text-ink-muted">
                    Show entry / payout date
                  </p>
                </div>
              </label>
            </div>
          </div>

          {bookError && (
            <p className="text-xs font-medium text-expense">{bookError}</p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingBook ? (
              <button
                type="button"
                onClick={() => {
                  setBookSheetOpen(false);
                  void handleDeleteBook(editingBook);
                }}
                className="min-h-[44px] px-3.5 rounded-xl bg-expense/12 text-expense text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete Book
              </button>
            ) : (
              <div />
            )}

            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer"
            >
              {editingBook ? "Save Changes" : "Create Book"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Add / Edit Entry Sheet */}
      <BottomSheet
        open={entrySheetOpen}
        onClose={() => setEntrySheetOpen(false)}
        title={
          editingEntry
            ? `Edit ${bookMeta.entryLabel}`
            : `Add ${bookMeta.entryLabel}`
        }
        description={
          activeBook ? `${activeBook.title} (${selectedYear})` : undefined
        }
      >
        <form onSubmit={(e) => void handleSaveEntry(e)} className="space-y-3.5">
          {(() => {
            const fields = bookMeta.fields;
            const parseQtyMult = (raw: string): number | null => {
              const m = /^\s*(\d+(?:\.\d+)?)/.exec(raw);
              if (!m) return null;
              const n = Number.parseFloat(m[1]);
              return Number.isFinite(n) && n > 0 ? n : null;
            };
            return (
              <>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink-muted">
                    {bookMeta.entryLabel} *
                  </span>
                  <input
                    type="text"
                    required
                    value={eName}
                    onChange={(e) => setEName(e.target.value)}
                    placeholder={bookMeta.namePlaceholder}
                    className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </label>

                {fields.showCategory && fields.categories.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-ink-muted">
                      Category
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {fields.categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setECategory(cat)}
                          className={cn(
                            "min-h-[30px] px-2.5 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer",
                            eCategory === cat
                              ? "bg-accent border-accent text-white"
                              : "bg-canvas border-border text-ink-muted hover:text-ink"
                          )}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(fields.showQuantity || fields.showUnitPrice) && (
                  <div className="grid grid-cols-2 gap-3">
                    {fields.showQuantity && (
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-ink-muted">
                          Qty / Unit
                        </span>
                        <input
                          type="text"
                          value={eQuantity}
                          onChange={(e) => {
                            const next = e.target.value;
                            setEQuantity(next);
                            const mult = parseQtyMult(next);
                            if (mult !== null && eUnitPrice > 0) {
                              setEPaid(Math.round(mult * eUnitPrice));
                            }
                          }}
                          placeholder="e.g. 5 kg, 2 pcs"
                          className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
                        />
                      </label>
                    )}
                    {fields.showUnitPrice && (
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-ink-muted">
                          Unit Price
                        </span>
                        <MoneyInput
                          valuePaise={eUnitPrice}
                          onChangePaise={(nextPaise) => {
                            setEUnitPrice(nextPaise);
                            const mult = parseQtyMult(eQuantity);
                            if (mult !== null && nextPaise > 0) {
                              setEPaid(Math.round(mult * nextPaise));
                            } else if (!eQuantity.trim() && nextPaise > 0) {
                              setEPaid(nextPaise);
                            }
                          }}
                        />
                      </label>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">
                      {bookMeta.targetLabel}
                    </span>
                    <MoneyInput valuePaise={eTarget} onChangePaise={setETarget} />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">
                      {bookMeta.paidLabel}
                    </span>
                    <MoneyInput valuePaise={ePaid} onChangePaise={setEPaid} />
                  </label>
                </div>

                {fields.showPurchasedToggle && (
                  <label className="flex items-center gap-2.5 rounded-xl bg-canvas border border-border px-3 py-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ePurchased}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEPurchased(checked);
                        if (checked && ePaid === 0 && eTarget > 0) {
                          setEPaid(eTarget);
                        }
                      }}
                      className="h-4 w-4 accent-[var(--color-accent)]"
                    />
                    <span className="text-xs font-semibold text-ink">
                      Marked as purchased (auto-fills spent if blank)
                    </span>
                  </label>
                )}

                {(fields.showVendor || fields.showPhone || fields.showReceipt) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {fields.showVendor && (
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-ink-muted">
                          {fields.vendorLabel}
                        </span>
                        <input
                          type="text"
                          value={eVendor}
                          onChange={(e) => setEVendor(e.target.value)}
                          placeholder="Shop, supplier or payee"
                          className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
                        />
                      </label>
                    )}
                    {fields.showPhone && (
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-ink-muted">
                          {fields.phoneLabel}
                        </span>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={ePhone}
                          onChange={(e) => setEPhone(e.target.value)}
                          placeholder="10-digit mobile"
                          className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 font-mono text-sm text-ink"
                        />
                      </label>
                    )}
                    {fields.showReceipt && (
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-ink-muted">
                          {bookMeta.refLabel}
                        </span>
                        <input
                          type="text"
                          value={eReceipt}
                          onChange={(e) => setEReceipt(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 font-mono text-sm text-ink"
                        />
                      </label>
                    )}
                  </div>
                )}

                <div
                  className={cn(
                    "grid gap-3",
                    showDate ? "grid-cols-2" : "grid-cols-1"
                  )}
                >
                  {showDate && (
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-ink-muted">Date</span>
                      <input
                        type="date"
                        value={eDate}
                        onChange={(e) => setEDate(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
                      />
                    </label>
                  )}
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">Mode</span>
                    <select
                      value={eMode}
                      onChange={(e) => setEMode(e.target.value as PaymentMode)}
                      className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="card">Card</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </div>

                <div
                  className={cn(
                    "grid grid-cols-1 gap-3",
                    fields.showCollector && "sm:grid-cols-2"
                  )}
                >
                  {fields.showCollector && (
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-ink-muted">
                        {fields.collectorLabel}
                      </span>
                      <input
                        type="text"
                        value={eCollector}
                        onChange={(e) => setECollector(e.target.value)}
                        placeholder="Committee member"
                        className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
                      />
                    </label>
                  )}
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-ink-muted">Note</span>
                    <input
                      type="text"
                      value={eNote}
                      onChange={(e) => setENote(e.target.value)}
                      placeholder={fields.notePlaceholder}
                      className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
                    />
                  </label>
                </div>
              </>
            );
          })()}

          {entryError && (
            <p className="text-xs font-medium text-expense">{entryError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[46px] rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer"
          >
            {editingEntry ? "Update Entry" : "Save Entry"}
          </button>
        </form>
      </BottomSheet>

      {/* Quick Collect Single Entry Sheet */}
      <BottomSheet
        open={collectTarget !== null}
        onClose={() => setCollectTarget(null)}
        title={collectTarget ? `Collect from ${collectTarget.name}` : "Collect"}
        description={
          collectTarget
            ? `Remaining ${bookMeta.dueLabel}: ${formatCurrency(getEntryDue(collectTarget), { locale })}`
            : undefined
        }
      >
        <form
          onSubmit={(e) => void handleConfirmQuickCollect(e)}
          className="space-y-4"
        >
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Amount Received Now
            </span>
            <MoneyInput
              valuePaise={collectPaise}
              onChangePaise={setCollectPaise}
              autoFocus
            />
          </label>

          <div className="grid grid-cols-3 gap-2">
            {(["cash", "upi", "bank"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCollectMode(m)}
                className={cn(
                  "min-h-[42px] rounded-xl text-xs font-semibold uppercase cursor-pointer",
                  collectMode === m
                    ? "bg-accent text-white"
                    : "bg-canvas border border-border text-ink-muted"
                )}
              >
                {m}
              </button>
            ))}
          </div>

          {collectPaise <= 0 && (
            <p className="text-xs text-ink-muted">
              Enter an amount greater than ₹0 to confirm collection.
            </p>
          )}
          <button
            type="submit"
            disabled={collectPaise <= 0}
            className="w-full min-h-[46px] rounded-xl bg-income text-white text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Confirm Collection
          </button>
        </form>
      </BottomSheet>

      {/* Door-to-Door Rapid Collect Mode */}
      {activeBook && (
        <RapidCollectSheet
          open={rapidOpen}
          onClose={() => setRapidOpen(false)}
          book={{ ...activeBook, year: selectedYear }}
          entries={safeEntries}
          collectorName={collectorName}
          onCollectorNameChange={setCollectorName}
          locale={locale}
          onLogAudit={logAudit}
          onSendWhatsApp={handleWhatsAppReceipt}
        />
      )}

      {/* Audit Log Sheet */}
      {activeBook && (
        <AuditLogSheet
          open={auditOpen}
          onClose={() => setAuditOpen(false)}
          bookTitle={activeBook.title}
          logs={auditLogs ?? []}
        />
      )}

      {/* Bulk CSV / TSV / Paste Import Sheet */}
      {activeBook && (
        <BookBulkImportSheet
          open={bulkImportOpen}
          onClose={() => setBulkImportOpen(false)}
          book={activeBook}
          year={selectedYear}
          existingEntries={safeEntries}
          collectorName={collectorName}
          onLogAudit={logAudit}
        />
      )}

      {/* Bulk or Selective Settle Partial -> Full Paid */}
      {activeBook && (
        <SettlePartialSheet
          open={settlePartialOpen}
          onClose={() => setSettlePartialOpen(false)}
          title="Settle Partial Payments"
          subtitle="Convert selected partial payers to Full Paid by setting their pledge equal to what they already paid."
          originalLabel="Pledge"
          items={partialSettleItems}
          onConfirm={handleSettlePartialEntries}
        />
      )}
    </section>
  );
}
