"use client";

import { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookmarkPlus,
  Building2,
  CheckCheck,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Filter,
  ImagePlus,
  LayoutTemplate,
  MoreHorizontal,
  Package,
  Palette,
  Pencil,
  Plus,
  Printer,
  Search,
  Star,
  Trash2,
  Users,
  X,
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
import { showToast } from "@/lib/ui-feedback";
import { amountToIndianWords, formatCurrency } from "@/lib/money";
import {
  ClientsDirectory,
  ProductsCatalog,
} from "@/modules/invoice/catalog-panel";
import {
  computeInvoiceTotals,
  INDIAN_STATES,
} from "@/modules/invoice/gst-engine";
import {
  exportGstSalesRegisterExcel,
  exportInvoiceDocx,
  exportInvoicePdf,
  printInvoice,
} from "@/modules/invoice/invoice-exports";
import { InvoicePreview } from "@/modules/invoice/invoice-preview";
import {
  BUILT_IN_INVOICE_TEMPLATES,
  COLOR_PRESET_SWATCHES,
  compressLogoFile,
  DEFAULT_INVOICE_TEMPLATE_ID,
  DOCUMENT_TITLE_PRESETS,
  getTemplateNameById,
  normalizeInvoiceStyle,
  resolveInvoiceStyle,
} from "@/modules/invoice/invoice-templates";
import { SignaturePad } from "@/modules/invoice/signature-pad";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { cn, formatDisplayDate, getLocalIsoDate } from "@/lib/utils";
import type {
  BusinessProfile,
  Invoice,
  InvoiceClient,
  InvoiceCornerStyle,
  InvoiceFontFamily,
  InvoiceHeaderAlign,
  InvoiceHeaderVariant,
  InvoiceLineItem,
  InvoiceLogoBackdrop,
  InvoicePageFrame,
  InvoiceStatus,
  InvoiceTableStyle,
  InvoiceTemplate,
  InvoiceTemplateStyle,
  InvoiceTotalsStyle,
  Paise,
} from "@/types/hisaab";

const PROFILE_ID = "default-business-profile";

function getStateName(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? "West Bengal";
}

function makeBlankLine(): InvoiceLineItem {
  return {
    id: crypto.randomUUID(),
    name: "",
    hsnSac: "",
    quantity: 1,
    unitPrice: 0,
    discountPercent: 0,
    gstRate: 18,
  };
}

export function InvoiceModule() {
  const locale = useWorkspaceStore((s) => s.locale);

  const profile = useLiveQuery(async () => {
    const p = await getLocalDb().businessProfiles.get(PROFILE_ID);
    return p && p.deletedAt === null ? p : null;
  }, []) ?? null;

  const invoices = useLiveQuery(async () => {
    const all = await getLocalDb().invoices.toArray();
    return all
      .filter((i) => i.deletedAt === null)
      .sort((a, b) => b.createdAt - a.createdAt);
  }, []) ?? [];

  const clients = useLiveQuery(async () => {
    const all = await getLocalDb().clients.toArray();
    return all
      .filter((c) => c.deletedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []) ?? [];

  const products = useLiveQuery(async () => {
    const all = await getLocalDb().products.toArray();
    return all
      .filter((p) => p.deletedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []) ?? [];

  const customTemplates = useLiveQuery(async () => {
    const all = await getLocalDb().invoiceTemplates.toArray();
    return all
      .filter((t) => t.deletedAt === null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, []) ?? [];

  const wallets = useLiveQuery(async () => {
    const all = await getLocalDb().wallets.toArray();
    return all.filter((w) => w.deletedAt === null && !w.archived);
  }, []) ?? [];

  // Phase 19 Sub-tabs, Filters & GSTR-1 Export state
  const [activeSection, setActiveSection] = useState<
    "invoices" | "clients" | "catalog"
  >("invoices");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "unpaid" | "paid">(
    "all"
  );
  const [monthFilter, setMonthFilter] = useState("all");
  const [excelBusy, setExcelBusy] = useState(false);

  // Sheets & busy states
  const [profileOpen, setProfileOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<"details" | "design" | "preview">(
    "details"
  );
  const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [markPaidTarget, setMarkPaidTarget] = useState<Invoice | null>(null);
  const [markPaidWalletId, setMarkPaidWalletId] = useState<string>("");
  const [paymentMode, setPaymentMode] = useState<"full" | "partial">("full");
  const [partialAmount, setPartialAmount] = useState<Paise>(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [settlePartialOpen, setSettlePartialOpen] = useState(false);

  // Business Profile form state
  const [bizName, setBizName] = useState("");
  const [bizGstin, setBizGstin] = useState("");
  const [bizState, setBizState] = useState("19");
  const [bizAddress, setBizAddress] = useState("");
  const [bizPhone, setBizPhone] = useState("");
  const [bizEmail, setBizEmail] = useState("");
  const [bizUpi, setBizUpi] = useState("");
  const [bizBankDetails, setBizBankDetails] = useState("");
  const [bizPrefix, setBizPrefix] = useState("HSB-");
  const [bizLogo, setBizLogo] = useState<string | null>(null);
  const [bizLogoError, setBizLogoError] = useState<string | null>(null);
  const [bizSig, setBizSig] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Invoice Editor form state
  const [invNumber, setInvNumber] = useState("HSB-1001");
  const [issueDate, setIssueDate] = useState(() => getLocalIsoDate());
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return getLocalIsoDate(d);
  });
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [saveClientToDir, setSaveClientToDir] = useState(true);
  const [clientName, setClientName] = useState("");
  const [clientGstin, setClientGstin] = useState("");
  const [clientState, setClientState] = useState("19");
  const [clientAddress, setClientAddress] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [gstEnabled, setGstEnabled] = useState(true);
  const [items, setItems] = useState<InvoiceLineItem[]>([makeBlankLine()]);
  const [notes, setNotes] = useState("");
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  // Studio Template & Design state
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    DEFAULT_INVOICE_TEMPLATE_ID
  );
  const [draftStyle, setDraftStyle] = useState<InvoiceTemplateStyle>(() =>
    resolveInvoiceStyle(null, null)
  );
  const [saveTplOpen, setSaveTplOpen] = useState(false);
  const [newTplName, setNewTplName] = useState("");
  const [newTplDefault, setNewTplDefault] = useState(false);
  const [tplSavedMsg, setTplSavedMsg] = useState<string | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const inv of invoices) {
      if (inv.issueDate && inv.issueDate.length >= 7) {
        set.add(inv.issueDate.slice(0, 7));
      }
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (monthFilter !== "all" && !inv.issueDate.startsWith(monthFilter)) {
        return false;
      }
      if (statusFilter === "paid" && inv.status !== "paid") return false;
      if (statusFilter === "unpaid" && inv.status === "paid") return false;
      if (q) {
        const hit =
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.clientSnapshot.name.toLowerCase().includes(q) ||
          inv.clientSnapshot.gstin.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [invoices, monthFilter, statusFilter, invoiceSearch]);

  const kpi = useMemo(() => {
    let totalBilled = 0;
    let totalCollected = 0;
    let balanceDue = 0;
    for (const inv of filteredInvoices) {
      const paid = Math.min(inv.paidAmount ?? 0, inv.grandTotal);
      totalBilled += inv.grandTotal;
      totalCollected += paid;
      balanceDue += Math.max(0, inv.grandTotal - paid);
    }
    return { totalBilled, totalCollected, balanceDue };
  }, [filteredInvoices]);

  const partialInvoices = useMemo(
    () =>
      invoices.filter(
        (inv) =>
          inv.status !== "paid" &&
          (inv.paidAmount ?? 0) > 0 &&
          (inv.paidAmount ?? 0) < inv.grandTotal
      ),
    [invoices]
  );

  const partialSettleItems = useMemo<SettlePartialItem[]>(
    () =>
      partialInvoices.map((inv) => {
        const paid = inv.paidAmount ?? 0;
        return {
          id: inv.id,
          title: inv.clientSnapshot.name || inv.invoiceNumber,
          subtitle: `${inv.invoiceNumber} · ${formatDisplayDate(inv.issueDate)}${inv.gstEnabled ? " · GST" : ""}`,
          originalAmount: inv.grandTotal,
          paidAmount: paid,
          waivedAmount: inv.grandTotal - paid,
        };
      }),
    [partialInvoices]
  );

  const handleSettlePartialInvoices = async (selectedIds: string[]) => {
    const idSet = new Set(selectedIds);
    const targets = partialInvoices.filter((inv) => idSet.has(inv.id));
    if (targets.length === 0) return;

    const snapshots = targets.map((inv) => ({
      id: inv.id,
      prevSettlementWaiver: inv.settlementWaiver ?? 0,
      prevGrandTotal: inv.grandTotal,
      prevStatus: inv.status,
      paid: inv.paidAmount ?? 0,
      waived: Math.max(0, inv.grandTotal - (inv.paidAmount ?? 0)),
    }));
    const totalWaived = snapshots.reduce((s, x) => s + x.waived, 0);
    const db = getLocalDb();

    // Record an explicit settlement waiver while preserving line-item subtotal & GST audit trail
    await Promise.all(
      snapshots.map((item) =>
        db.invoices.update(item.id, {
          settlementWaiver: item.prevSettlementWaiver + item.waived,
          grandTotal: item.paid,
          status: "paid",
          ...touchSyncMeta(),
        })
      )
    );

    showToast({
      message: `Marked ${snapshots.length} partial ${snapshots.length === 1 ? "invoice" : "invoices"} as Full Paid (waived ${formatCurrency(totalWaived)})`,
      onUndo: async () => {
        await Promise.all(
          snapshots.map((item) =>
            db.invoices.update(item.id, {
              settlementWaiver: item.prevSettlementWaiver,
              grandTotal: item.prevGrandTotal,
              status: item.prevStatus,
              ...touchSyncMeta(),
            })
          )
        );
      },
    });
  };

  const openProfileSheet = () => {
    setBizName(profile?.businessName ?? "");
    setBizGstin(profile?.gstin ?? "");
    setBizState(profile?.stateCode ?? "19");
    setBizAddress(profile?.address ?? "");
    setBizPhone(profile?.phone ?? "");
    setBizEmail(profile?.email ?? "");
    setBizUpi(profile?.upiId ?? "");
    setBizBankDetails(profile?.bankDetails ?? "");
    setBizPrefix(profile?.invoicePrefix ?? "HSB-");
    setBizLogo(profile?.logoDataUrl ?? null);
    setBizLogoError(null);
    setBizSig(profile?.signatureDataUrl ?? null);
    setProfileOpen(true);
  };

  const handleLogoFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBizLogoError(null);
    try {
      const compressed = await compressLogoFile(file);
      setBizLogo(compressed);
    } catch (err) {
      setBizLogoError(
        err instanceof Error ? err.message : "Could not load logo image."
      );
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bizName.trim()) return;
    const db = getLocalDb();
    const existing = await db.businessProfiles.get(PROFILE_ID);
    const nextRecord: BusinessProfile = {
      ...(existing ?? createSyncMeta()),
      ...touchSyncMeta(),
      id: PROFILE_ID,
      businessName: bizName.trim(),
      gstin: bizGstin.trim().toUpperCase(),
      stateCode: bizState,
      stateName: getStateName(bizState),
      address: bizAddress.trim(),
      phone: bizPhone.trim(),
      email: bizEmail.trim(),
      upiId: bizUpi.trim(),
      bankDetails: bizBankDetails.trim(),
      logoDataUrl: bizLogo,
      signatureDataUrl: bizSig,
      invoicePrefix: bizPrefix.trim() || "HSB-",
      nextInvoiceNumber: existing?.nextInvoiceNumber ?? 1001,
      defaultTemplateId:
        existing?.defaultTemplateId ?? DEFAULT_INVOICE_TEMPLATE_ID,
    };
    await db.businessProfiles.put(nextRecord);
    setProfileOpen(false);
  };

  const openNewInvoice = (prefillClient?: InvoiceClient) => {
    const prefix = profile?.invoicePrefix ?? "HSB-";
    const nextNum = profile?.nextInvoiceNumber ?? 1001 + invoices.length;
    const defaultTplId =
      customTemplates.find((t) => t.isDefault)?.id ??
      profile?.defaultTemplateId ??
      DEFAULT_INVOICE_TEMPLATE_ID;
    const initialStyle = resolveInvoiceStyle(
      { templateId: defaultTplId, gstEnabled: true },
      profile,
      customTemplates
    );

    setEditingInvoiceId(null);
    setInvNumber(`${prefix}${nextNum}`);
    setIssueDate(getLocalIsoDate());
    const d = new Date();
    d.setDate(d.getDate() + 14);
    setDueDate(getLocalIsoDate(d));
    if (prefillClient) {
      setSelectedClientId(prefillClient.id);
      setSaveClientToDir(false);
      setClientName(prefillClient.name);
      setClientGstin(prefillClient.gstin);
      setClientState(prefillClient.stateCode || profile?.stateCode || "19");
      setClientAddress(prefillClient.address);
      setClientPhone(prefillClient.phone);
    } else {
      setSelectedClientId(null);
      setSaveClientToDir(true);
      setClientName("");
      setClientGstin("");
      setClientState(profile?.stateCode ?? "19");
      setClientAddress("");
      setClientPhone("");
    }
    setGstEnabled(true);
    setItems([makeBlankLine()]);
    setNotes("");
    setSelectedTemplateId(defaultTplId);
    setDraftStyle(initialStyle);
    setEditorTab("details");
    setSaveTplOpen(false);
    setTplSavedMsg(null);
    setEditorOpen(true);
  };

  const openEditInvoice = (inv: Invoice) => {
    const resolved = resolveInvoiceStyle(inv, profile, customTemplates);
    setEditingInvoiceId(inv.id);
    setInvNumber(inv.invoiceNumber);
    setIssueDate(inv.issueDate);
    setDueDate(inv.dueDate);
    setSelectedClientId(inv.clientId ?? null);
    setSaveClientToDir(false);
    setClientName(inv.clientSnapshot.name);
    setClientGstin(inv.clientSnapshot.gstin);
    setClientState(inv.clientSnapshot.stateCode || profile?.stateCode || "19");
    setClientAddress(inv.clientSnapshot.address);
    setClientPhone(inv.clientSnapshot.phone);
    setGstEnabled(inv.gstEnabled);
    setItems(inv.items.length > 0 ? inv.items : [makeBlankLine()]);
    setNotes(inv.notes || "");
    setSelectedTemplateId(inv.templateId || DEFAULT_INVOICE_TEMPLATE_ID);
    setDraftStyle(resolved);
    setEditorTab("details");
    setSaveTplOpen(false);
    setTplSavedMsg(null);
    setEditorOpen(true);
  };

  const handleDuplicateInvoice = (inv: Invoice) => {
    const prefix = profile?.invoicePrefix ?? "HSB-";
    const nextNum = profile?.nextInvoiceNumber ?? 1001 + invoices.length;
    const resolved = resolveInvoiceStyle(inv, profile, customTemplates);
    const today = getLocalIsoDate();
    const due = new Date();
    due.setDate(due.getDate() + 14);

    setEditingInvoiceId(null);
    setInvNumber(`${prefix}${nextNum}`);
    setIssueDate(today);
    setDueDate(getLocalIsoDate(due));
    setSelectedClientId(inv.clientId ?? null);
    setSaveClientToDir(false);
    setClientName(inv.clientSnapshot.name);
    setClientGstin(inv.clientSnapshot.gstin);
    setClientState(inv.clientSnapshot.stateCode || profile?.stateCode || "19");
    setClientAddress(inv.clientSnapshot.address);
    setClientPhone(inv.clientSnapshot.phone);
    setGstEnabled(inv.gstEnabled);
    setItems(
      inv.items.length > 0
        ? inv.items.map((item) => ({ ...item, id: crypto.randomUUID() }))
        : [makeBlankLine()]
    );
    setNotes(inv.notes || "");
    setSelectedTemplateId(inv.templateId || DEFAULT_INVOICE_TEMPLATE_ID);
    setDraftStyle(resolved);
    setEditorTab("details");
    setSaveTplOpen(false);
    setTplSavedMsg(null);
    setEditorOpen(true);
  };

  const handleSelectSavedClient = (clientId: string) => {
    if (!clientId) {
      setSelectedClientId(null);
      return;
    }
    const client = clients.find((c) => c.id === clientId);
    if (!client) return;
    setSelectedClientId(client.id);
    setSaveClientToDir(false);
    setClientName(client.name);
    setClientGstin(client.gstin);
    setClientState(client.stateCode || profile?.stateCode || "19");
    setClientAddress(client.address);
    setClientPhone(client.phone);
  };

  const handleAddProductFromCatalog = (productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const newItem: InvoiceLineItem = {
      id: crypto.randomUUID(),
      name: prod.name,
      hsnSac: prod.hsnSac,
      quantity: 1,
      unitPrice: prod.unitPrice,
      discountPercent: 0,
      gstRate: prod.gstRate,
    };
    setItems((prev) => {
      if (
        prev.length === 1 &&
        !prev[0].name.trim() &&
        prev[0].unitPrice === 0
      ) {
        return [newItem];
      }
      return [...prev, newItem];
    });
  };

  const openPaymentSheet = (inv: Invoice) => {
    const remaining = Math.max(0, inv.grandTotal - (inv.paidAmount ?? 0));
    setMarkPaidWalletId(wallets[0]?.id || "");
    setPaymentMode("full");
    setPartialAmount(remaining);
    setMarkPaidTarget(inv);
  };

  const handleExportGstExcel = async () => {
    if (filteredInvoices.length === 0) return;
    setExcelBusy(true);
    try {
      await exportGstSalesRegisterExcel(
        filteredInvoices,
        profile,
        monthFilter === "all" ? "All" : monthFilter
      );
    } catch (err) {
      showToast({
        message:
          err instanceof Error
            ? err.message
            : "Failed to export GST Excel register.",
      });
    } finally {
      setExcelBusy(false);
    }
  };

  const applyTemplateChoice = (
    templateId: string,
    style: InvoiceTemplateStyle
  ) => {
    setSelectedTemplateId(templateId);
    setDraftStyle({ ...style });
  };

  const patchStyle = (patch: Partial<InvoiceTemplateStyle>) => {
    setDraftStyle((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveCustomTemplate = async () => {
    const cleanName = newTplName.trim();
    if (!cleanName) return;
    const db = getLocalDb();
    const created: InvoiceTemplate = {
      ...createSyncMeta(),
      name: cleanName,
      description: `Custom ${draftStyle.headerLayout} · ${draftStyle.tableStyle}`,
      baseTemplateId: selectedTemplateId,
      style: { ...draftStyle },
      isDefault: newTplDefault,
    };

    await db.transaction(
      "rw",
      [db.invoiceTemplates, db.businessProfiles],
      async () => {
        if (newTplDefault) {
          for (const existing of customTemplates) {
            if (existing.isDefault) {
              await db.invoiceTemplates.update(existing.id, {
                isDefault: false,
                ...touchSyncMeta(),
              });
            }
          }
          if (profile) {
            await db.businessProfiles.update(PROFILE_ID, {
              defaultTemplateId: created.id,
              ...touchSyncMeta(),
            });
          }
        }
        await db.invoiceTemplates.add(created);
      }
    );

    setSelectedTemplateId(created.id);
    setNewTplName("");
    setNewTplDefault(false);
    setSaveTplOpen(false);
    setTplSavedMsg(`Saved "${cleanName}"`);
    setTimeout(() => setTplSavedMsg(null), 2600);
  };

  const handleSetDefaultTemplate = async (templateId: string) => {
    const db = getLocalDb();
    await db.transaction(
      "rw",
      [db.invoiceTemplates, db.businessProfiles],
      async () => {
        for (const t of customTemplates) {
          const shouldBeDefault = t.id === templateId;
          if (Boolean(t.isDefault) !== shouldBeDefault) {
            await db.invoiceTemplates.update(t.id, {
              isDefault: shouldBeDefault,
              ...touchSyncMeta(),
            });
          }
        }
        if (profile) {
          await db.businessProfiles.update(PROFILE_ID, {
            defaultTemplateId: templateId,
            ...touchSyncMeta(),
          });
        }
      }
    );
  };

  const handleDeleteCustomTemplate = async (tpl: InvoiceTemplate) => {
    await softDeleteRecord(getLocalDb().invoiceTemplates, tpl.id);
    if (selectedTemplateId === tpl.id) {
      setSelectedTemplateId(DEFAULT_INVOICE_TEMPLATE_ID);
    }
  };

  const liveTotals = useMemo(
    () =>
      computeInvoiceTotals(
        items,
        gstEnabled,
        profile?.stateCode ?? "19",
        clientState
      ),
    [items, gstEnabled, profile?.stateCode, clientState]
  );

  const updateLine = (id: string, patch: Partial<InvoiceLineItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.name.trim().length > 0);
    if (!clientName.trim()) {
      setInvoiceError("Enter a client or customer name before saving.");
      setEditorTab("details");
      return;
    }
    if (validItems.length === 0) {
      setInvoiceError("Add at least 1 line item with a description.");
      setEditorTab("details");
      return;
    }
    setInvoiceError(null);

    const existingInvoice = editingInvoiceId
      ? invoices.find((inv) => inv.id === editingInvoiceId) ?? null
      : null;
    const totals = computeInvoiceTotals(
      validItems,
      gstEnabled,
      profile?.stateCode ?? "19",
      clientState,
      existingInvoice?.settlementWaiver ?? 0
    );

    const db = getLocalDb();
    let resolvedClientId: string | null = selectedClientId;

    if (saveClientToDir) {
      const cleanName = clientName.trim();
      const matched =
        (resolvedClientId
          ? clients.find((c) => c.id === resolvedClientId)
          : undefined) ??
        clients.find(
          (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
        );

      if (matched) {
        resolvedClientId = matched.id;
        await db.clients.update(matched.id, {
          name: cleanName,
          gstin: clientGstin.trim().toUpperCase(),
          stateCode: clientState,
          stateName: getStateName(clientState),
          address: clientAddress.trim(),
          phone: clientPhone.trim(),
          ...touchSyncMeta(),
        });
      } else {
        const newClient: InvoiceClient = {
          ...createSyncMeta(),
          name: cleanName,
          gstin: clientGstin.trim().toUpperCase(),
          stateCode: clientState,
          stateName: getStateName(clientState),
          address: clientAddress.trim(),
          phone: clientPhone.trim(),
          email: "",
        };
        await db.clients.put(newClient);
        resolvedClientId = newClient.id;
      }
    }

    if (editingInvoiceId) {
      const nextPaid = Math.min(
        existingInvoice?.paidAmount ?? 0,
        totals.grandTotal
      );
      const nextStatus: InvoiceStatus =
        (totals.grandTotal > 0 && nextPaid >= totals.grandTotal) ||
        (totals.grandTotal === 0 && totals.settlementWaiver > 0)
          ? "paid"
          : nextPaid > 0
            ? "partial"
            : existingInvoice?.status === "draft"
              ? "draft"
              : existingInvoice?.status === "overdue"
                ? "overdue"
                : "sent";

      await db.invoices.update(editingInvoiceId, {
        invoiceNumber: invNumber.trim() || "INV-001",
        issueDate,
        dueDate,
        clientId: resolvedClientId,
        clientSnapshot: {
          name: clientName.trim(),
          gstin: clientGstin.trim().toUpperCase(),
          stateCode: clientState,
          stateName: getStateName(clientState),
          address: clientAddress.trim(),
          phone: clientPhone.trim(),
        },
        gstEnabled,
        items: validItems,
        subtotal: totals.subtotal,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        settlementWaiver: totals.settlementWaiver,
        grandTotal: totals.grandTotal,
        paidAmount: nextPaid,
        status: nextStatus,
        notes: notes.trim(),
        templateId: selectedTemplateId,
        styleSnapshot: { ...draftStyle },
        ...touchSyncMeta(),
      });
    } else {
      const record: Invoice = {
        ...createSyncMeta(),
        invoiceNumber: invNumber.trim() || "INV-001",
        issueDate,
        dueDate,
        clientId: resolvedClientId,
        clientSnapshot: {
          name: clientName.trim(),
          gstin: clientGstin.trim().toUpperCase(),
          stateCode: clientState,
          stateName: getStateName(clientState),
          address: clientAddress.trim(),
          phone: clientPhone.trim(),
        },
        gstEnabled,
        items: validItems,
        subtotal: totals.subtotal,
        cgstTotal: totals.cgstTotal,
        sgstTotal: totals.sgstTotal,
        igstTotal: totals.igstTotal,
        grandTotal: totals.grandTotal,
        paidAmount: 0,
        status: "sent",
        notes: notes.trim(),
        linkedWalletId: null,
        templateId: selectedTemplateId,
        styleSnapshot: { ...draftStyle },
      };

      await db.transaction(
        "rw",
        [db.invoices, db.businessProfiles],
        async () => {
          await db.invoices.put(record);
          if (profile) {
            await db.businessProfiles.update(PROFILE_ID, {
              nextInvoiceNumber: (profile.nextInvoiceNumber || 1001) + 1,
              ...touchSyncMeta(),
            });
          }
        }
      );
    }

    setEditorOpen(false);
  };

  const handleConfirmMarkPaid = async () => {
    if (!markPaidTarget) return;
    const alreadyPaid = Math.min(
      markPaidTarget.paidAmount ?? 0,
      markPaidTarget.grandTotal
    );
    const remaining = Math.max(0, markPaidTarget.grandTotal - alreadyPaid);
    const payNow =
      paymentMode === "full"
        ? remaining
        : Math.min(Math.max(0, partialAmount), remaining);
    if (payNow <= 0) return;

    const nextPaid = alreadyPaid + payNow;
    const nextStatus: InvoiceStatus =
      nextPaid >= markPaidTarget.grandTotal ? "paid" : "partial";
    const db = getLocalDb();
    const sourceRefId = `invoice-payment:${markPaidTarget.id}:${Date.now()}`;

    await db.transaction(
      "rw",
      [db.invoices, db.walletTransactions],
      async () => {
        await db.invoices.update(markPaidTarget.id, {
          status: nextStatus,
          paidAmount: nextPaid,
          linkedWalletId:
            markPaidWalletId || markPaidTarget.linkedWalletId || null,
          ...touchSyncMeta(),
        });

        if (markPaidWalletId) {
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: markPaidWalletId,
            type: "income",
            amount: payNow,
            category: "Business",
            paymentMode: "upi",
            note: `${nextStatus === "paid" ? "Invoice" : "Partial Payment"} ${markPaidTarget.invoiceNumber} — ${markPaidTarget.clientSnapshot.name}`,
            date: getLocalIsoDate(),
            sourceRefId,
          });
        }
      }
    );

    setMarkPaidTarget(null);
  };

  const runInvoiceAction = async (
    inv: Invoice,
    action: "pdf" | "docx" | "a4" | "58mm" | "80mm"
  ) => {
    setBusyId(inv.id);
    try {
      if (action === "pdf") {
        await exportInvoicePdf(inv, profile, locale, customTemplates);
      }
      if (action === "docx") {
        await exportInvoiceDocx(inv, profile, locale, customTemplates);
      }
      if (action === "a4" || action === "58mm" || action === "80mm") {
        await printInvoice(inv, profile, action, locale, customTemplates);
      }
    } finally {
      setBusyId(null);
    }
  };

  const activeDefaultTemplateId =
    customTemplates.find((t) => t.isDefault)?.id ??
    profile?.defaultTemplateId ??
    DEFAULT_INVOICE_TEMPLATE_ID;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Invoice Studio
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeSection === "invoices" && partialInvoices.length > 0 && (
            <button
              type="button"
              onClick={() => setSettlePartialOpen(true)}
              className="min-h-[42px] px-3 rounded-xl bg-income/12 border border-income/30 text-xs font-semibold text-income hover:bg-income/20 flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Adjust invoice totals to match received partial payments and mark as Full Paid"
            >
              <CheckCheck className="h-4 w-4" />
              <span>Settle Partial ({partialInvoices.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={openProfileSheet}
            className="min-h-[42px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <Building2 className="h-4 w-4 text-accent" />
            {profile?.businessName ? "Brand & Profile" : "Setup Business"}
          </button>
          <button
            type="button"
            onClick={() => openNewInvoice()}
            className="min-h-[42px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New Invoice
          </button>
        </div>
      </div>

      {/* Sub-Tabs: Invoices | Clients | Catalog */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-surface border border-border p-1">
        {(
          [
            {
              id: "invoices",
              label: `Invoices (${invoices.length})`,
              icon: FileText,
            },
            {
              id: "clients",
              label: `Clients (${clients.length})`,
              icon: Users,
            },
            {
              id: "catalog",
              label: `Catalog (${products.length})`,
              icon: Package,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={cn(
                "min-h-[40px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                activeSection === tab.id
                  ? "bg-accent text-accent-fg"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION: CLIENTS DIRECTORY */}
      {activeSection === "clients" && (
        <ClientsDirectory
          clients={clients}
          defaultStateCode={profile?.stateCode ?? "19"}
          onCreateInvoiceForClient={(client) => openNewInvoice(client)}
        />
      )}

      {/* SECTION: PRODUCTS / SERVICES CATALOG */}
      {activeSection === "catalog" && <ProductsCatalog products={products} />}

      {/* SECTION: INVOICES LIST */}
      {activeSection === "invoices" && (
        <>
          {invoices.length === 0 ? (
            <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
                <FileText className="h-6 w-6" />
              </div>
              <h2 className="font-display text-lg font-bold text-ink">
                Studio-Grade GST &amp; UPI Invoices
              </h2>
              <p className="text-xs text-ink-muted max-w-md mx-auto">
                Upload your logo, save recurring clients &amp; services, pick from 16 built-in templates, track partial payments, and export PDF, Word (.docx), or GSTR-1 Excel offline.
              </p>
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  onClick={openProfileSheet}
                  className="min-h-[44px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink cursor-pointer"
                >
                  1. Setup Brand &amp; Logo
                </button>
                <button
                  type="button"
                  onClick={() => openNewInvoice()}
                  className="min-h-[44px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
                >
                  2. Create Invoice
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* KPI Summary Strip — responsive 2+1 layout on mobile, 3-col on desktop */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="col-span-2 sm:col-span-1 rounded-2xl bg-surface border border-border p-3 min-w-0 overflow-hidden">
                  <p className="text-[11px] text-ink-muted truncate">Total Billed</p>
                  <PrivacyAmount
                    paise={kpi.totalBilled}
                    className="text-lg sm:text-lg font-bold text-ink mt-0.5 block truncate"
                  />
                </div>
                <div className="rounded-2xl bg-surface border border-border p-3 min-w-0 overflow-hidden">
                  <p className="text-[11px] text-ink-muted truncate">Collected</p>
                  <PrivacyAmount
                    paise={kpi.totalCollected}
                    className="text-sm min-[380px]:text-base sm:text-lg font-bold text-income mt-0.5 block truncate"
                  />
                </div>
                <div className="rounded-2xl bg-surface border border-border p-3 min-w-0 overflow-hidden">
                  <p className="text-[11px] text-ink-muted truncate">Balance Due</p>
                  <PrivacyAmount
                    paise={kpi.balanceDue}
                    className={cn(
                      "text-sm min-[380px]:text-base sm:text-lg font-bold mt-0.5 block truncate",
                      kpi.balanceDue > 0 ? "text-pending" : "text-ink-muted"
                    )}
                  />
                </div>
              </div>

              {/* Search, Status Filter, Month Filter & GSTR-1 Excel Export */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                    placeholder="Search invoice #, client, GSTIN..."
                    className="w-full min-h-[38px] rounded-xl bg-surface border border-border pl-8 pr-3 text-xs text-ink"
                  />
                </div>

                <CustomDropdown
                  label="Filter"
                  icon={<Filter className="h-3.5 w-3.5 text-accent" />}
                  activeDot={statusFilter !== "all"}
                  size="sm"
                  items={[
                    {
                      id: "all",
                      label: "All Invoices",
                      selected: statusFilter === "all",
                      onSelect: () => setStatusFilter("all"),
                    },
                    {
                      id: "unpaid",
                      label: "Unpaid / Partial",
                      selected: statusFilter === "unpaid",
                      onSelect: () => setStatusFilter("unpaid"),
                    },
                    {
                      id: "paid",
                      label: "Paid",
                      selected: statusFilter === "paid",
                      onSelect: () => setStatusFilter("paid"),
                    },
                  ]}
                />

                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="flex-1 sm:flex-none min-h-[38px] rounded-xl bg-surface border border-border px-2.5 text-xs text-ink"
                >
                  <option value="all">All Months</option>
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {ym}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={excelBusy || filteredInvoices.length === 0}
                  onClick={() => void handleExportGstExcel()}
                  className="flex-1 sm:flex-none justify-center min-h-[38px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold text-ink hover:border-accent/50 flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-income" />
                  <span>{excelBusy ? "Exporting..." : "GSTR-1 Excel"}</span>
                </button>
              </div>

              {(statusFilter !== "all" || monthFilter !== "all") && (
                <div className="flex flex-wrap items-center gap-2">
                  {statusFilter !== "all" && (
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-full bg-accent/12 border border-accent/30 text-accent text-xs font-semibold hover:bg-accent/20 transition-colors cursor-pointer"
                    >
                      <span>
                        Filter: {statusFilter === "unpaid" ? "Unpaid / Partial" : "Paid"}
                      </span>
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                  {monthFilter !== "all" && (
                    <button
                      type="button"
                      onClick={() => setMonthFilter("all")}
                      className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-full bg-accent/12 border border-accent/30 text-accent text-xs font-semibold hover:bg-accent/20 transition-colors cursor-pointer"
                    >
                      <span>Month: {monthFilter}</span>
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </div>
              )}

              {filteredInvoices.length === 0 ? (
                <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-ink">
                    No invoices match the current filters
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setInvoiceSearch("");
                      setStatusFilter("all");
                      setMonthFilter("all");
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink hover:border-accent/50 transition-colors cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredInvoices.map((inv) => {
                    const isBusy = busyId === inv.id;
                    const tplLabel = getTemplateNameById(
                      inv.templateId,
                      customTemplates
                    );
                    const accentHex =
                      inv.styleSnapshot?.primaryColor ?? "#0D9488";
                    const paid = Math.min(inv.paidAmount ?? 0, inv.grandTotal);
                    const balanceDue = Math.max(0, inv.grandTotal - paid);

                    return (
                      <div
                        key={inv.id}
                        className="rounded-2xl bg-surface border border-border p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-accent">
                                {inv.invoiceNumber}
                              </span>
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase",
                                  inv.status === "paid"
                                    ? "bg-income/15 text-income"
                                    : inv.status === "partial"
                                      ? "bg-warning/15 text-warning"
                                      : inv.status === "overdue"
                                        ? "bg-expense/15 text-expense"
                                        : "bg-pending/15 text-pending"
                                )}
                              >
                                {inv.status}
                              </span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-canvas border border-border text-[10px] font-medium text-ink-muted max-w-full truncate">
                                <span
                                  style={{ backgroundColor: accentHex }}
                                  className="h-2 w-2 shrink-0 rounded-full"
                                />
                                <span className="truncate">{tplLabel}</span>
                              </span>
                            </div>
                            <h3 className="font-display text-sm font-bold text-ink mt-1 truncate">
                              {inv.clientSnapshot.name}
                            </h3>
                            <p className="text-[11px] text-ink-muted">
                              Issued {formatDisplayDate(inv.issueDate)} · {inv.items.length}{" "}
                              item(s) ·{" "}
                              {inv.gstEnabled ? "GST Enabled" : "Non-GST"}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-baseline sm:flex-col sm:items-end gap-x-2.5 gap-y-0.5 text-left sm:text-right shrink-0">
                            <PrivacyAmount
                              paise={inv.grandTotal}
                              className="text-lg font-bold text-ink"
                            />
                            {paid > 0 && balanceDue > 0 && (
                              <span className="text-[10px] font-semibold text-warning">
                                Paid <PrivacyAmount paise={paid} /> · Due{" "}
                                <PrivacyAmount paise={balanceDue} />
                              </span>
                            )}
                            {inv.gstEnabled && (
                              <span className="text-[10px] text-ink-muted">
                                Tax:{" "}
                                <PrivacyAmount
                                  paise={
                                    inv.cgstTotal +
                                    inv.sgstTotal +
                                    inv.igstTotal
                                  }
                                />
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Export & Status Action Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewInvoice(inv)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 text-accent" />{" "}
                              Preview
                            </button>
                            <CustomDropdown
                              label={isBusy ? "Working..." : "Export & Print"}
                              icon={<Download className="h-3.5 w-3.5 text-accent" />}
                              size="sm"
                              variant="canvas"
                              disabled={isBusy}
                              items={[
                                {
                                  id: "pdf",
                                  label: "Export PDF",
                                  icon: <FileText className="h-3.5 w-3.5 text-accent" />,
                                  onSelect: () => void runInvoiceAction(inv, "pdf"),
                                },
                                {
                                  id: "docx",
                                  label: "Export Word (.docx)",
                                  icon: <FileCode2 className="h-3.5 w-3.5 text-accent" />,
                                  onSelect: () => void runInvoiceAction(inv, "docx"),
                                },
                                {
                                  id: "a4",
                                  label: "Print A4",
                                  icon: <Printer className="h-3.5 w-3.5" />,
                                  dividerBefore: true,
                                  onSelect: () => void runInvoiceAction(inv, "a4"),
                                },
                                {
                                  id: "80mm",
                                  label: "Thermal Print (80mm)",
                                  icon: <Printer className="h-3.5 w-3.5" />,
                                  onSelect: () => void runInvoiceAction(inv, "80mm"),
                                },
                                {
                                  id: "58mm",
                                  label: "Thermal Print (58mm)",
                                  icon: <Printer className="h-3.5 w-3.5" />,
                                  onSelect: () => void runInvoiceAction(inv, "58mm"),
                                },
                              ]}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {inv.status !== "paid" && (
                              <button
                                type="button"
                                onClick={() => openPaymentSheet(inv)}
                                className="min-h-[34px] px-3 rounded-lg bg-income text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {inv.status === "partial"
                                  ? "Add Payment"
                                  : "Record Payment"}
                              </button>
                            )}
                            <CustomDropdown
                              label="Actions"
                              icon={<MoreHorizontal className="h-3.5 w-3.5" />}
                              size="sm"
                              variant="canvas"
                              align="right"
                              items={[
                                {
                                  id: "edit",
                                  label: "Edit Invoice",
                                  icon: <Pencil className="h-3.5 w-3.5" />,
                                  onSelect: () => openEditInvoice(inv),
                                },
                                {
                                  id: "duplicate",
                                  label: "Duplicate Invoice",
                                  icon: <Copy className="h-3.5 w-3.5" />,
                                  onSelect: () => handleDuplicateInvoice(inv),
                                },
                                {
                                  id: "delete",
                                  label: "Delete Invoice",
                                  icon: <Trash2 className="h-3.5 w-3.5" />,
                                  danger: true,
                                  dividerBefore: true,
                                  onSelect: () => {
                                    void softDeleteRecord(
                                      getLocalDb().invoices,
                                      inv.id
                                    ).then(() => {
                                      showToast({
                                        message: `Deleted ${inv.invoiceNumber}`,
                                        onUndo: () =>
                                          restoreSoftDeletedRecord(
                                            getLocalDb().invoices,
                                            inv.id
                                          ),
                                      });
                                    });
                                  },
                                },
                              ]}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Business Profile, Logo & Signature Sheet */}
      <BottomSheet
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Brand Profile, Logo & Signature"
        description="Embedded automatically into PDF, Word (.docx), Print, and UPI QR codes."
        className="md:max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3.5">
          {/* Logo Uploader */}
          <div className="rounded-xl bg-canvas border border-border p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">
                Business Logo (optional)
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleLogoFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="min-h-[34px] px-3 rounded-lg bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-accent" />
                  {bizLogo ? "Change Logo" : "Upload Logo"}
                </button>
                {bizLogo && (
                  <button
                    type="button"
                    onClick={() => setBizLogo(null)}
                    aria-label="Remove logo"
                    className="min-h-[34px] px-2 rounded-lg bg-surface border border-border text-xs text-expense cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            {bizLogo ? (
              <div
                style={{
                  backgroundImage:
                    "linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)",
                  backgroundSize: "12px 12px",
                  backgroundPosition: "0 0, 0 6px, 6px -6px, -6px 0px",
                }}
                className="rounded-lg bg-canvas border border-border p-2.5 flex items-center justify-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={bizLogo}
                  alt="Uploaded business logo"
                  className="max-h-14 max-w-[200px] object-contain bg-transparent"
                />
              </div>
            ) : (
              <p className="text-[11px] text-ink-muted">
                PNG, JPG, WebP, or SVG.
              </p>
            )}
            {bizLogoError && (
              <p className="text-[11px] text-expense">{bizLogoError}</p>
            )}
          </div>

          <input
            type="text"
            required
            value={bizName}
            onChange={(e) => setBizName(e.target.value)}
            placeholder="Business / Freelancer Name"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={bizGstin}
              onChange={(e) => setBizGstin(e.target.value)}
              placeholder="GSTIN (optional)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink uppercase"
            />
            <select
              value={bizState}
              onChange={(e) => setBizState(e.target.value)}
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={bizUpi}
              onChange={(e) => setBizUpi(e.target.value)}
              placeholder="UPI ID (for QR code)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
            <input
              type="text"
              value={bizPrefix}
              onChange={(e) => setBizPrefix(e.target.value)}
              placeholder="Prefix (e.g., HSB-)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="tel"
              value={bizPhone}
              onChange={(e) => setBizPhone(e.target.value)}
              placeholder="Phone number"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
            <input
              type="email"
              value={bizEmail}
              onChange={(e) => setBizEmail(e.target.value)}
              placeholder="Email (optional)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
          </div>
          <input
            type="text"
            value={bizAddress}
            onChange={(e) => setBizAddress(e.target.value)}
            placeholder="Business address"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          />
          <textarea
            rows={2}
            value={bizBankDetails}
            onChange={(e) => setBizBankDetails(e.target.value)}
            placeholder="Bank details (optional: Bank Name, A/C No, IFSC, Branch)"
            className="w-full rounded-xl bg-canvas border border-border px-3 py-2 text-xs text-ink resize-none"
          />

          <SignaturePad valueDataUrl={bizSig} onChange={setBizSig} />

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            Save Brand Profile
          </button>
        </form>
      </BottomSheet>

      {/* Studio Invoice Editor Sheet */}
      <BottomSheet
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingInvoiceId ? "Edit Invoice" : "Studio Invoice Builder"}
        description={
          liveTotals.isInterState
            ? "Inter-State detected → IGST auto-applied"
            : "Intra-State detected → CGST + SGST auto-split"
        }
        className="md:max-w-3xl"
      >
        <form onSubmit={(e) => void handleSaveInvoice(e)} className="space-y-4">
          {/* 3-Tab Studio Switcher */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-canvas border border-border p-1">
            {(
              [
                { id: "details", label: "1. Details", icon: FileText },
                { id: "design", label: "2. Templates", icon: Palette },
                { id: "preview", label: "3. Live Preview", icon: Eye },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEditorTab(tab.id)}
                  className={cn(
                    "min-h-[38px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                    editorTab === tab.id
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: DETAILS */}
          {editorTab === "details" && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={invNumber}
                  onChange={(e) => setInvNumber(e.target.value)}
                  placeholder="Invoice #"
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
                />
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
                />
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
                />
              </div>

              {/* Saved Client Quick-Fill */}
              {clients.length > 0 && (
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-accent shrink-0" />
                  <select
                    value={selectedClientId ?? ""}
                    onChange={(e) => handleSelectSavedClient(e.target.value)}
                    className="flex-1 min-h-[40px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
                  >
                    <option value="">Load saved client...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.gstin ? ` · ${c.gstin}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (selectedClientId) setSelectedClientId(null);
                    if (invoiceError) setInvoiceError(null);
                  }}
                  placeholder="Client / Customer Name"
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
                />
                <select
                  value={clientState}
                  onChange={(e) => setClientState(e.target.value)}
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>
                      Client State: {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={clientGstin}
                  onChange={(e) => setClientGstin(e.target.value)}
                  placeholder="Client GSTIN (optional)"
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink uppercase"
                />
                <label className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 flex items-center justify-between text-xs font-semibold text-ink cursor-pointer">
                  <span>Enable Indian GST</span>
                  <input
                    type="checkbox"
                    checked={gstEnabled}
                    onChange={(e) => setGstEnabled(e.target.checked)}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                  placeholder="Client billing address (optional)"
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
                />
                <input
                  type="tel"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="Client phone (optional)"
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
                />
              </div>

              <label className="flex items-center gap-2 text-[11px] font-medium text-ink-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveClientToDir}
                  onChange={(e) => setSaveClientToDir(e.target.checked)}
                />
                Save / update this client in Clients Directory
              </label>

              {/* Line Items */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink">
                    Line Items
                  </span>
                  <div className="flex items-center gap-2">
                    {products.length > 0 && (
                      <select
                        value=""
                        onChange={(e) => {
                          if (e.target.value) {
                            handleAddProductFromCatalog(e.target.value);
                          }
                        }}
                        className="min-h-[32px] max-w-[190px] rounded-lg bg-canvas border border-border px-2 text-[11px] font-semibold text-accent cursor-pointer"
                      >
                        <option value="">+ From Catalog</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.gstRate}%)
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => [...prev, makeBlankLine()])
                      }
                      className="text-xs font-semibold text-accent flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Row
                    </button>
                  </div>
                </div>

                {items.map((line) => (
                  <div
                    key={line.id}
                    className="rounded-xl bg-canvas border border-border p-3 space-y-2"
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={line.name}
                        onChange={(e) => {
                          updateLine(line.id, { name: e.target.value });
                          if (invoiceError) setInvoiceError(null);
                        }}
                        placeholder="Item / Service description"
                        className="flex-1 min-h-[40px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                      />
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setItems((prev) =>
                              prev.filter((i) => i.id !== line.id)
                            )
                          }
                          className="min-h-[40px] min-w-[40px] flex items-center justify-center text-ink-muted hover:text-expense cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={line.hsnSac}
                        onChange={(e) =>
                          updateLine(line.id, { hsnSac: e.target.value })
                        }
                        placeholder="HSN/SAC"
                        className="min-h-[40px] rounded-lg bg-surface border border-border px-2.5 font-mono text-xs text-ink"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={String(line.quantity)}
                        onChange={(e) =>
                          updateLine(line.id, {
                            quantity: Math.max(
                              0,
                              Number.parseFloat(e.target.value) || 0
                            ),
                          })
                        }
                        placeholder="Qty"
                        className="min-h-[40px] rounded-lg bg-surface border border-border px-2.5 font-mono text-xs text-ink"
                      />
                      <MoneyInput
                        valuePaise={line.unitPrice}
                        onChangePaise={(p: Paise) =>
                          updateLine(line.id, { unitPrice: p })
                        }
                        placeholder="Rate"
                      />
                      <select
                        disabled={!gstEnabled}
                        value={line.gstRate}
                        onChange={(e) =>
                          updateLine(line.id, {
                            gstRate: Number(e.target.value),
                          })
                        }
                        className="min-h-[40px] rounded-lg bg-surface border border-border px-2 text-xs text-ink disabled:opacity-40"
                      >
                        {[0, 5, 12, 18, 28].map((r) => (
                          <option key={r} value={r}>
                            GST {r}%
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes or payment terms (optional)"
                className="w-full rounded-xl bg-canvas border border-border px-3 py-2 text-xs text-ink resize-none"
              />

              {/* Live Totals Preview */}
              <div className="rounded-xl bg-canvas border border-border p-3.5 space-y-1 text-xs">
                <div className="flex justify-between text-ink-muted">
                  <span>Subtotal</span>
                  <PrivacyAmount paise={liveTotals.subtotal} />
                </div>
                {gstEnabled && !liveTotals.isInterState && (
                  <>
                    <div className="flex justify-between text-ink-muted">
                      <span>CGST</span>
                      <PrivacyAmount paise={liveTotals.cgstTotal} />
                    </div>
                    <div className="flex justify-between text-ink-muted">
                      <span>SGST</span>
                      <PrivacyAmount paise={liveTotals.sgstTotal} />
                    </div>
                  </>
                )}
                {gstEnabled && liveTotals.isInterState && (
                  <div className="flex justify-between text-ink-muted">
                    <span>IGST</span>
                    <PrivacyAmount paise={liveTotals.igstTotal} />
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm text-ink pt-1.5 border-t border-border">
                  <span>Grand Total</span>
                  <PrivacyAmount
                    paise={liveTotals.grandTotal}
                    className="text-accent"
                  />
                </div>
                <p className="text-[11px] text-ink-muted pt-1">
                  {amountToIndianWords(liveTotals.grandTotal)}
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: STUDIO TEMPLATES & DEEP CUSTOMIZER */}
          {editorTab === "design" && (
            <div className="space-y-4">
              {/* Saved Custom Templates */}
              {customTemplates.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                      <Star className="h-3.5 w-3.5 text-warning" />
                      My Custom Templates ({customTemplates.length})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {customTemplates.map((tpl) => {
                      const isSelected = selectedTemplateId === tpl.id;
                      const isDef = activeDefaultTemplateId === tpl.id;
                      return (
                        <div
                          key={tpl.id}
                          className={cn(
                            "rounded-xl border p-2.5 flex items-center justify-between gap-2 transition-colors",
                            isSelected
                              ? "border-accent bg-accent/8"
                              : "border-border bg-canvas"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              applyTemplateChoice(tpl.id, tpl.style)
                            }
                            className="flex-1 text-left flex items-center gap-2.5 cursor-pointer min-w-0"
                          >
                            <span
                              style={{ backgroundColor: tpl.style.primaryColor }}
                              className="h-7 w-7 rounded-lg shrink-0 border border-black/10"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-ink truncate">
                                {tpl.name}
                              </div>
                              <div className="text-[10px] text-ink-muted truncate">
                                {tpl.style.headerLayout} · {tpl.style.tableStyle} ·{" "}
                                {tpl.style.fontFamily}
                              </div>
                            </div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                void handleSetDefaultTemplate(tpl.id)
                              }
                              title="Set as default template"
                              className={cn(
                                "p-1.5 rounded-lg cursor-pointer",
                                isDef
                                  ? "text-warning"
                                  : "text-ink-muted hover:text-ink"
                              )}
                            >
                              <Star
                                className="h-3.5 w-3.5"
                                fill={isDef ? "currentColor" : "none"}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteCustomTemplate(tpl)
                              }
                              title="Delete custom template"
                              className="p-1.5 rounded-lg text-ink-muted hover:text-expense cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 12 Built-in Studio Templates */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink flex items-center gap-1.5">
                    <LayoutTemplate className="h-3.5 w-3.5 text-accent" />
                    Built-in Studio Templates ({BUILT_IN_INVOICE_TEMPLATES.length})
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {BUILT_IN_INVOICE_TEMPLATES.map((tpl) => {
                    const isSelected = selectedTemplateId === tpl.id;
                    const isDef = activeDefaultTemplateId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className={cn(
                          "rounded-xl border p-2.5 space-y-2 transition-colors",
                          isSelected
                            ? "border-accent bg-accent/8 ring-1 ring-accent/40"
                            : "border-border bg-canvas hover:border-accent/50"
                        )}
                      >
                        {/* Mini Visual Skeleton */}
                        {(() => {
                          const norm = normalizeInvoiceStyle(tpl.style);
                          const isHdrFilled = norm.headerVariant === "filled";
                          const isHdrOutlined = norm.headerVariant === "outlined";
                          const isHdrTinted = norm.headerVariant === "tinted";
                          const cornerCls =
                            norm.cornerStyle === "sharp"
                              ? "rounded-[2px]"
                              : norm.cornerStyle === "soft"
                                ? "rounded-xl"
                                : "rounded-lg";
                          return (
                            <button
                              type="button"
                              onClick={() => applyTemplateChoice(tpl.id, norm)}
                              className="w-full text-left space-y-1.5 cursor-pointer"
                            >
                              <div
                                style={{
                                  borderLeft:
                                    norm.pageFrame === "ribbon"
                                      ? `4px solid ${norm.primaryColor}`
                                      : undefined,
                                  borderColor:
                                    norm.pageFrame === "editorial-border"
                                      ? norm.primaryColor
                                      : undefined,
                                }}
                                className={cn(
                                  "h-14 bg-white border border-slate-200 overflow-hidden flex flex-col justify-between relative",
                                  cornerCls
                                )}
                              >
                                {norm.pageFrame === "top-bar" && (
                                  <div
                                    style={{ backgroundColor: norm.primaryColor }}
                                    className="h-1 w-full shrink-0"
                                  />
                                )}
                                {norm.pageFrame === "corner-accent" && (
                                  <div
                                    style={{ backgroundColor: norm.accentColor }}
                                    className="h-1 w-6 shrink-0"
                                  />
                                )}
                                <div className="p-1.5 flex-1 flex flex-col justify-between">
                                  <div
                                    style={{
                                      backgroundColor: isHdrFilled
                                        ? norm.primaryColor
                                        : isHdrTinted
                                          ? norm.surfaceTint
                                          : "transparent",
                                      border: isHdrOutlined
                                        ? `1px solid ${norm.primaryColor}`
                                        : undefined,
                                      borderBottom:
                                        !isHdrFilled && !isHdrOutlined
                                          ? `1.5px solid ${norm.primaryColor}`
                                          : undefined,
                                    }}
                                    className={cn(
                                      "h-4 rounded-[2px] flex items-center px-1 gap-1",
                                      norm.headerAlign === "center"
                                        ? "justify-center"
                                        : norm.headerAlign === "left"
                                          ? "justify-start"
                                          : "justify-between"
                                    )}
                                  >
                                    <span
                                      style={{
                                        backgroundColor: isHdrFilled
                                          ? "#FFFFFF"
                                          : norm.primaryColor,
                                      }}
                                      className="h-1.5 w-8 rounded-full"
                                    />
                                    {norm.headerAlign !== "center" && (
                                      <span
                                        style={{
                                          backgroundColor: isHdrFilled
                                            ? "rgba(255,255,255,0.72)"
                                            : norm.accentColor,
                                        }}
                                        className="h-1 w-4 rounded-full"
                                      />
                                    )}
                                  </div>
                                  <div className="space-y-1">
                                    <div
                                      style={{
                                        backgroundColor:
                                          norm.tableStyle === "bold"
                                            ? norm.primaryColor
                                            : norm.tableStyle === "minimal"
                                              ? "transparent"
                                              : norm.accentColor,
                                        borderBottom:
                                          norm.tableStyle === "minimal"
                                            ? `1px solid ${norm.primaryColor}`
                                            : undefined,
                                      }}
                                      className="h-1.5 w-full rounded-[1px]"
                                    />
                                    <div className="flex items-center justify-between gap-1">
                                      <div
                                        style={{ backgroundColor: norm.surfaceTint }}
                                        className="h-1.5 w-3/5 rounded-[1px]"
                                      />
                                      <div
                                        style={{
                                          backgroundColor:
                                            norm.totalsStyle === "filled"
                                              ? norm.primaryColor
                                              : "transparent",
                                          border:
                                            norm.totalsStyle === "outlined"
                                              ? `1px solid ${norm.primaryColor}`
                                              : undefined,
                                          borderTop:
                                            norm.totalsStyle === "minimal"
                                              ? `1px solid ${norm.primaryColor}`
                                              : undefined,
                                        }}
                                        className="h-1.5 w-1/4 rounded-[1px]"
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <div>
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-xs font-bold text-ink truncate">
                                    {tpl.name}
                                  </span>
                                  <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-surface text-ink-muted">
                                    {tpl.category}
                                  </span>
                                </div>
                                <p className="text-[10px] text-ink-muted line-clamp-1">
                                  {tpl.description}
                                </p>
                              </div>
                            </button>
                          );
                        })()}
                        <div className="flex items-center justify-between pt-1 border-t border-border/60">
                          <span className="text-[10px] text-ink-muted capitalize">
                            {normalizeInvoiceStyle(tpl.style).headerVariant} · {normalizeInvoiceStyle(tpl.style).headerAlign}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleSetDefaultTemplate(tpl.id)}
                            title="Set as default"
                            className={cn(
                              "text-[10px] font-semibold flex items-center gap-0.5 cursor-pointer",
                              isDef
                                ? "text-warning"
                                : "text-ink-muted hover:text-ink"
                            )}
                          >
                            <Star
                              className="h-3 w-3"
                              fill={isDef ? "currentColor" : "none"}
                            />
                            {isDef ? "Default" : "Set"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Deep Customizer */}
              <div className="rounded-2xl bg-canvas border border-border p-3.5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">
                    Customize Active Template
                  </span>
                  <button
                    type="button"
                    onClick={() => setSaveTplOpen((prev) => !prev)}
                    className="min-h-[32px] px-2.5 rounded-lg bg-accent/12 text-accent text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Save as Custom Template
                  </button>
                </div>

                {tplSavedMsg && (
                  <div className="rounded-lg bg-income/12 text-income px-3 py-1.5 text-xs font-semibold">
                    {tplSavedMsg}
                  </div>
                )}

                {saveTplOpen && (
                  <div className="rounded-xl bg-surface border border-accent/40 p-3 space-y-2.5">
                    <input
                      type="text"
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      placeholder="Custom template name (e.g. Studio Brand GST)"
                      className="w-full min-h-[38px] rounded-lg bg-canvas border border-border px-3 text-xs text-ink"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-ink-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newTplDefault}
                          onChange={(e) => setNewTplDefault(e.target.checked)}
                        />
                        Set as default for new invoices
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleSaveCustomTemplate()}
                        disabled={!newTplName.trim()}
                        title={!newTplName.trim() ? "Enter a template name first" : undefined}
                        className="min-h-[34px] px-3 rounded-lg bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Save Template
                      </button>
                    </div>
                  </div>
                )}

                {/* Color Swatches + Custom Pickers */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-ink-muted">
                    Brand Palette
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {COLOR_PRESET_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() =>
                          patchStyle({
                            primaryColor: sw.primary,
                            accentColor: sw.accent,
                            surfaceTint: sw.tint,
                          })
                        }
                        title={sw.label}
                        style={{ backgroundColor: sw.primary }}
                        className={cn(
                          "h-7 w-7 rounded-full border-2 cursor-pointer transition-transform hover:scale-105",
                          draftStyle.primaryColor.toLowerCase() ===
                            sw.primary.toLowerCase()
                            ? "border-ink scale-105"
                            : "border-white/70"
                        )}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <label className="flex items-center justify-between rounded-lg bg-surface border border-border px-2.5 py-1.5 text-[11px] text-ink">
                      <span>Primary</span>
                      <input
                        type="color"
                        value={draftStyle.primaryColor}
                        onChange={(e) =>
                          patchStyle({ primaryColor: e.target.value })
                        }
                        className="h-5 w-7 cursor-pointer bg-transparent border-0"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg bg-surface border border-border px-2.5 py-1.5 text-[11px] text-ink">
                      <span>Accent</span>
                      <input
                        type="color"
                        value={draftStyle.accentColor}
                        onChange={(e) =>
                          patchStyle({ accentColor: e.target.value })
                        }
                        className="h-5 w-7 cursor-pointer bg-transparent border-0"
                      />
                    </label>
                    <label className="flex items-center justify-between rounded-lg bg-surface border border-border px-2.5 py-1.5 text-[11px] text-ink">
                      <span>Surface</span>
                      <input
                        type="color"
                        value={draftStyle.surfaceTint}
                        onChange={(e) =>
                          patchStyle({ surfaceTint: e.target.value })
                        }
                        className="h-5 w-7 cursor-pointer bg-transparent border-0"
                      />
                    </label>
                  </div>
                </div>

                {/* Composable Design Controls — Live Toggles for Any Template */}
                {(() => {
                  const activeTokens = normalizeInvoiceStyle(draftStyle);
                  return (
                    <div className="space-y-3">
                      {/* Header Fill Style & Alignment */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Header Style
                          </span>
                          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "filled", label: "Filled" },
                                { id: "outlined", label: "Outlined" },
                                { id: "tinted", label: "Tinted" },
                                { id: "clean", label: "Clean" },
                              ] as const satisfies readonly { id: InvoiceHeaderVariant; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ headerVariant: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.headerVariant === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Header Alignment
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "split", label: "Split" },
                                { id: "center", label: "Center" },
                                { id: "left", label: "Left" },
                              ] as const satisfies readonly { id: InvoiceHeaderAlign; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ headerAlign: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.headerAlign === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Page Frame */}
                      <div className="space-y-1">
                        <span className="text-[11px] font-semibold text-ink-muted">
                          Page Frame &amp; Accent
                        </span>
                        <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-surface border border-border">
                          {(
                            [
                              { id: "none", label: "None" },
                              { id: "top-bar", label: "Top Bar" },
                              { id: "ribbon", label: "Ribbon" },
                              { id: "editorial-border", label: "Frame" },
                              { id: "corner-accent", label: "Corner" },
                            ] as const satisfies readonly { id: InvoicePageFrame; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => patchStyle({ pageFrame: opt.id })}
                              className={cn(
                                "min-h-[30px] rounded-lg text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer",
                                activeTokens.pageFrame === opt.id
                                  ? "bg-accent text-white shadow-xs"
                                  : "text-ink-muted hover:text-ink"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Totals Style, Corners & Logo Backdrop */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Totals Card
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "filled", label: "Filled" },
                                { id: "outlined", label: "Outlined" },
                                { id: "minimal", label: "Minimal" },
                              ] as const satisfies readonly { id: InvoiceTotalsStyle; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ totalsStyle: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.totalsStyle === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Corner Radius
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "sharp", label: "Sharp" },
                                { id: "rounded", label: "Balanced" },
                                { id: "soft", label: "Soft" },
                              ] as const satisfies readonly { id: InvoiceCornerStyle; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ cornerStyle: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.cornerStyle === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Logo Background
                          </span>
                          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "none", label: "Transparent" },
                                { id: "pill", label: "Soft Pill" },
                              ] as const satisfies readonly { id: InvoiceLogoBackdrop; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ logoBackdrop: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.logoBackdrop === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Typography & Table Style */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Typography
                          </span>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "sans", label: "Sans" },
                                { id: "serif", label: "Serif" },
                                { id: "mono", label: "Mono" },
                              ] as const satisfies readonly { id: InvoiceFontFamily; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ fontFamily: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.fontFamily === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Table Style
                          </span>
                          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-surface border border-border">
                            {(
                              [
                                { id: "striped", label: "Striped" },
                                { id: "bordered", label: "Grid" },
                                { id: "minimal", label: "Minimal" },
                                { id: "bold", label: "Bold" },
                              ] as const satisfies readonly { id: InvoiceTableStyle; label: string }[]
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchStyle({ tableStyle: opt.id })}
                                className={cn(
                                  "min-h-[30px] rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                  activeTokens.tableStyle === opt.id
                                    ? "bg-accent text-white shadow-xs"
                                    : "text-ink-muted hover:text-ink"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Document Title & Footer Note */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Document Title
                          </span>
                          <input
                            type="text"
                            list="doc-title-presets"
                            value={draftStyle.documentTitle}
                            onChange={(e) =>
                              patchStyle({ documentTitle: e.target.value })
                            }
                            placeholder="TAX INVOICE"
                            className="w-full min-h-[38px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                          />
                          <datalist id="doc-title-presets">
                            {DOCUMENT_TITLE_PRESETS.map((t) => (
                              <option key={t} value={t} />
                            ))}
                          </datalist>
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Footer Tagline
                          </span>
                          <input
                            type="text"
                            value={draftStyle.footerNote}
                            onChange={(e) =>
                              patchStyle({ footerNote: e.target.value })
                            }
                            placeholder="Thank you for your business!"
                            className="w-full min-h-[38px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                          />
                        </div>
                      </div>

                      {/* Visibility Toggles */}
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold text-ink-muted">
                          Visible Sections &amp; Accents
                        </span>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {(
                            [
                              { key: "showLogo", label: "Logo" },
                              { key: "showGstin", label: "GSTIN" },
                              { key: "showHsn", label: "HSN/SAC" },
                              { key: "showUpiQr", label: "UPI QR" },
                              { key: "showAmountInWords", label: "In Words" },
                              { key: "showBankDetails", label: "Bank Info" },
                              { key: "showSignature", label: "Signature" },
                              { key: "showNotes", label: "Notes" },
                              { key: "showWatermark", label: "Watermark" },
                            ] as const
                          ).map((toggle) => (
                            <label
                              key={toggle.key}
                              className="min-h-[34px] rounded-lg bg-surface border border-border px-2.5 flex items-center justify-between text-[11px] font-medium text-ink cursor-pointer"
                            >
                              <span>{toggle.label}</span>
                              <input
                                type="checkbox"
                                checked={Boolean(activeTokens[toggle.key])}
                                onChange={(e) =>
                                  patchStyle({ [toggle.key]: e.target.checked })
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 3: LIVE WYSIWYG PREVIEW */}
          {editorTab === "preview" && (() => {
            const editingInv = editingInvoiceId
              ? invoices.find((inv) => inv.id === editingInvoiceId) ?? null
              : null;
            return (
            <InvoicePreview
              invoice={{
                invoiceNumber: invNumber,
                issueDate,
                dueDate,
                clientSnapshot: {
                  name: clientName || "Client / Customer Name",
                  gstin: clientGstin,
                  stateCode: clientState,
                  stateName: getStateName(clientState),
                  address: clientAddress,
                  phone: clientPhone,
                },
                gstEnabled,
                items,
                notes,
                paidAmount: editingInv?.paidAmount,
                status: editingInv?.status,
                settlementWaiver: editingInv?.settlementWaiver,
              }}
              profile={profile}
              style={draftStyle}
              locale={locale}
            />
            );
          })()}

          {invoiceError && (
            <p className="text-xs font-medium text-expense">{invoiceError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editingInvoiceId ? "Update Invoice" : "Save Invoice"}
          </button>
        </form>
      </BottomSheet>

      {/* Quick Preview Sheet for Saved Invoices */}
      <BottomSheet
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={
          previewInvoice
            ? `Preview · ${previewInvoice.invoiceNumber}`
            : "Invoice Preview"
        }
        description="Matches PDF, Word (.docx), and A4 Print layout."
        className="md:max-w-3xl"
      >
        {previewInvoice && (
          <div className="space-y-3">
            <InvoicePreview
              invoice={previewInvoice}
              profile={profile}
              style={resolveInvoiceStyle(
                previewInvoice,
                profile,
                customTemplates
              )}
              locale={locale}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void runInvoiceAction(previewInvoice, "pdf")}
                className="min-h-[40px] px-4 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="h-4 w-4" /> Export PDF
              </button>
              <button
                type="button"
                onClick={() => void runInvoiceAction(previewInvoice, "docx")}
                className="min-h-[40px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="h-4 w-4 text-accent" /> Export Word
              </button>
              <button
                type="button"
                onClick={() => void runInvoiceAction(previewInvoice, "a4")}
                className="min-h-[40px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="h-4 w-4" /> Print A4
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Record Payment (Full or Partial) -> Wallet Bridge Sheet */}
      <BottomSheet
        open={Boolean(markPaidTarget)}
        onClose={() => setMarkPaidTarget(null)}
        title="Record Invoice Payment"
        description={
          markPaidTarget
            ? `${markPaidTarget.invoiceNumber} · ${markPaidTarget.clientSnapshot.name}`
            : undefined
        }
      >
        {markPaidTarget && (() => {
          const alreadyPaid = Math.min(
            markPaidTarget.paidAmount ?? 0,
            markPaidTarget.grandTotal
          );
          const remaining = Math.max(0, markPaidTarget.grandTotal - alreadyPaid);
          const effectivePay =
            paymentMode === "full"
              ? remaining
              : Math.min(Math.max(0, partialAmount), remaining);

          return (
            <div className="space-y-4">
              <div className="rounded-xl bg-canvas border border-border p-3.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span>Invoice Total</span>
                  <PrivacyAmount paise={markPaidTarget.grandTotal} />
                </div>
                {alreadyPaid > 0 && (
                  <div className="flex items-center justify-between text-xs text-income">
                    <span>Already Paid</span>
                    <PrivacyAmount paise={alreadyPaid} />
                  </div>
                )}
                <div className="flex items-center justify-between text-sm font-bold text-ink pt-1.5 border-t border-border">
                  <span>Balance Due</span>
                  <PrivacyAmount paise={remaining} className="text-accent" />
                </div>
              </div>

              {/* Full vs Partial Toggle */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-canvas border border-border p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMode("full");
                    setPartialAmount(remaining);
                  }}
                  className={cn(
                    "min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition-colors",
                    paymentMode === "full"
                      ? "bg-income text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  Full Balance
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMode("partial");
                    if (partialAmount <= 0 || partialAmount >= remaining) {
                      setPartialAmount(Math.round(remaining / 2));
                    }
                  }}
                  className={cn(
                    "min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition-colors",
                    paymentMode === "partial"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  Partial Payment
                </button>
              </div>

              {paymentMode === "partial" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-ink-muted">
                      Amount Received Now
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[25, 50].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            setPartialAmount(Math.round((remaining * pct) / 100))
                          }
                          className="px-2 py-0.5 rounded-md bg-canvas border border-border text-[10px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <MoneyInput
                    valuePaise={partialAmount}
                    onChangePaise={setPartialAmount}
                    placeholder="Enter partial amount"
                  />
                </div>
              )}

              {wallets.length > 0 && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-ink-muted">
                    Auto-log Income into Wallet
                  </span>
                  <select
                    value={markPaidWalletId}
                    onChange={(e) => setMarkPaidWalletId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                  >
                    <option value="">Don&apos;t log to Wallet</option>
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        Credit Wallet: {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {effectivePay <= 0 && (
                <p className="text-xs text-ink-muted">
                  Enter an amount greater than ₹0 to record payment.
                </p>
              )}
              <button
                type="button"
                disabled={effectivePay <= 0}
                onClick={() => void handleConfirmMarkPaid()}
                className="w-full min-h-[48px] rounded-2xl bg-income text-white font-display text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {paymentMode === "full" || effectivePay >= remaining
                  ? "Confirm Full Payment"
                  : "Record Partial Payment"}
              </button>
            </div>
          );
        })()}
      </BottomSheet>

      <SettlePartialSheet
        open={settlePartialOpen}
        onClose={() => setSettlePartialOpen(false)}
        title="Settle Partial Invoices"
        subtitle="Adjust selected invoices' grand total (and proportional GST) to match the amount already received, marking them Full Paid."
        originalLabel="Billed"
        items={partialSettleItems}
        onConfirm={handleSettlePartialInvoices}
      />
    </section>
  );
}
