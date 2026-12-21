"use client";

import { useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  BookmarkPlus,
  Building2,
  CheckCircle2,
  Eye,
  FileCode2,
  FileText,
  ImagePlus,
  LayoutTemplate,
  Palette,
  Pencil,
  Plus,
  Printer,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  createSyncMeta,
  getLocalDb,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { amountToIndianWords } from "@/lib/money";
import {
  computeInvoiceTotals,
  INDIAN_STATES,
} from "@/modules/invoice/gst-engine";
import {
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
  resolveInvoiceStyle,
} from "@/modules/invoice/invoice-templates";
import { SignaturePad } from "@/modules/invoice/signature-pad";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { cn } from "@/lib/utils";
import type {
  BusinessProfile,
  Invoice,
  InvoiceFontFamily,
  InvoiceHeaderLayout,
  InvoiceLineItem,
  InvoiceStatus,
  InvoiceTableStyle,
  InvoiceTemplate,
  InvoiceTemplateStyle,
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
  const [busyId, setBusyId] = useState<string | null>(null);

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
  const [issueDate, setIssueDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [clientName, setClientName] = useState("");
  const [clientGstin, setClientGstin] = useState("");
  const [clientState, setClientState] = useState("19");
  const [clientAddress, setClientAddress] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [gstEnabled, setGstEnabled] = useState(true);
  const [items, setItems] = useState<InvoiceLineItem[]>([makeBlankLine()]);
  const [notes, setNotes] = useState("");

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

  const openNewInvoice = () => {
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
    setIssueDate(new Date().toISOString().slice(0, 10));
    const d = new Date();
    d.setDate(d.getDate() + 14);
    setDueDate(d.toISOString().slice(0, 10));
    setClientName("");
    setClientGstin("");
    setClientState(profile?.stateCode ?? "19");
    setClientAddress("");
    setClientPhone("");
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
    if (!clientName.trim() || validItems.length === 0) return;

    const totals = computeInvoiceTotals(
      validItems,
      gstEnabled,
      profile?.stateCode ?? "19",
      clientState
    );

    const db = getLocalDb();

    if (editingInvoiceId) {
      await db.invoices.update(editingInvoiceId, {
        invoiceNumber: invNumber.trim() || "INV-001",
        issueDate,
        dueDate,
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
        clientId: null,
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

      await db.transaction("rw", [db.invoices, db.businessProfiles], async () => {
        await db.invoices.put(record);
        if (profile) {
          await db.businessProfiles.update(PROFILE_ID, {
            nextInvoiceNumber: (profile.nextInvoiceNumber || 1001) + 1,
            ...touchSyncMeta(),
          });
        }
      });
    }

    setEditorOpen(false);
  };

  const handleConfirmMarkPaid = async () => {
    if (!markPaidTarget) return;
    const db = getLocalDb();
    const sourceRefId = `invoice-paid:${markPaidTarget.id}`;

    await db.transaction("rw", [db.invoices, db.walletTransactions], async () => {
      await db.invoices.update(markPaidTarget.id, {
        status: "paid" as InvoiceStatus,
        paidAmount: markPaidTarget.grandTotal,
        linkedWalletId: markPaidWalletId || null,
        ...touchSyncMeta(),
      });

      if (markPaidWalletId) {
        const alreadyLogged = await db.walletTransactions
          .where("sourceRefId")
          .equals(sourceRefId)
          .first();
        if (!alreadyLogged) {
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: markPaidWalletId,
            type: "income",
            amount: markPaidTarget.grandTotal,
            category: "Business",
            paymentMode: "upi",
            note: `Invoice ${markPaidTarget.invoiceNumber} — ${markPaidTarget.clientSnapshot.name}`,
            date: new Date().toISOString().slice(0, 10),
            sourceRefId,
          });
        }
      }
    });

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
          <p className="text-xs text-ink-muted">
            12 Studio Templates · Custom Branding &amp; Logo · GST Auto-Engine · PDF, Word &amp; Print
          </p>
        </div>

        <div className="flex items-center gap-2">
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
            onClick={openNewInvoice}
            className="min-h-[42px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New Invoice
          </button>
        </div>
      </div>

      {/* Invoices List */}
      {invoices.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
            <FileText className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-ink">
            Studio-Grade GST &amp; UPI Invoices
          </h2>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Upload your logo, pick from 12 built-in templates or save your own custom design, and export crisp PDF, Word (.docx), or 58mm/80mm thermal receipts offline.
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
              onClick={openNewInvoice}
              className="min-h-[44px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
            >
              2. Create Invoice
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => {
            const isBusy = busyId === inv.id;
            const tplLabel = getTemplateNameById(inv.templateId, customTemplates);
            const accentHex =
              inv.styleSnapshot?.primaryColor ?? "#0D9488";

            return (
              <div
                key={inv.id}
                className="rounded-2xl bg-surface border border-border p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-accent">
                        {inv.invoiceNumber}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase",
                          inv.status === "paid"
                            ? "bg-income/15 text-income"
                            : inv.status === "overdue"
                              ? "bg-expense/15 text-expense"
                              : "bg-pending/15 text-pending"
                        )}
                      >
                        {inv.status}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-canvas border border-border text-[10px] font-medium text-ink-muted">
                        <span
                          style={{ backgroundColor: accentHex }}
                          className="h-2 w-2 rounded-full"
                        />
                        {tplLabel}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-ink mt-1">
                      {inv.clientSnapshot.name}
                    </h3>
                    <p className="text-[11px] text-ink-muted">
                      Issued {inv.issueDate} · {inv.items.length} item(s) ·{" "}
                      {inv.gstEnabled ? "GST Enabled" : "Non-GST"}
                    </p>
                  </div>

                  <div className="text-right">
                    <PrivacyAmount
                      paise={inv.grandTotal}
                      className="text-lg font-bold text-ink block"
                    />
                    {inv.gstEnabled && (
                      <span className="text-[10px] text-ink-muted">
                        Tax:{" "}
                        <PrivacyAmount
                          paise={inv.cgstTotal + inv.sgstTotal + inv.igstTotal}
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
                      <Eye className="h-3.5 w-3.5 text-accent" /> Preview
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "pdf")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5 text-accent" /> PDF
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "docx")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-accent" /> Word
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "a4")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" /> A4
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "80mm")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink cursor-pointer"
                    >
                      80mm
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditInvoice(inv)}
                      aria-label="Edit invoice"
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                    {inv.status !== "paid" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMarkPaidWalletId(wallets[0]?.id || "");
                          setMarkPaidTarget(inv);
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-income text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void softDeleteRecord(getLocalDb().invoices, inv.id)
                      }
                      aria-label="Delete invoice"
                      className="p-1.5 text-ink-muted hover:text-expense cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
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
              <div className="rounded-lg bg-white border border-border p-2.5 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={bizLogo}
                  alt="Uploaded business logo"
                  className="max-h-14 max-w-[200px] object-contain"
                />
              </div>
            ) : (
              <p className="text-[11px] text-ink-muted">
                Auto-compressed locally in your browser (PNG/JPG/WebP/SVG). Stored offline &amp; synced securely.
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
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

              {/* Line Items */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink">
                    Line Items
                  </span>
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
                        onChange={(e) =>
                          updateLine(line.id, { name: e.target.value })
                        }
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
                        <button
                          type="button"
                          onClick={() => applyTemplateChoice(tpl.id, tpl.style)}
                          className="w-full text-left space-y-1.5 cursor-pointer"
                        >
                          <div
                            style={{
                              borderLeft:
                                tpl.style.headerLayout === "sidebar"
                                  ? `4px solid ${tpl.style.primaryColor}`
                                  : undefined,
                            }}
                            className="h-12 rounded-lg bg-white border border-slate-200 overflow-hidden p-1.5 flex flex-col justify-between"
                          >
                            <div
                              style={{
                                backgroundColor:
                                  tpl.style.headerLayout === "banner"
                                    ? tpl.style.primaryColor
                                    : "transparent",
                                borderBottom:
                                  tpl.style.headerLayout !== "banner"
                                    ? `1.5px solid ${tpl.style.primaryColor}`
                                    : "none",
                              }}
                              className={cn(
                                "h-3.5 rounded-xs flex items-center px-1",
                                tpl.style.headerLayout === "centered"
                                  ? "justify-center"
                                  : "justify-between"
                              )}
                            >
                              <span
                                style={{
                                  backgroundColor:
                                    tpl.style.headerLayout === "banner"
                                      ? "#FFFFFF"
                                      : tpl.style.primaryColor,
                                }}
                                className="h-1.5 w-8 rounded-full"
                              />
                              {tpl.style.headerLayout !== "centered" && (
                                <span
                                  style={{
                                    backgroundColor:
                                      tpl.style.headerLayout === "banner"
                                        ? "rgba(255,255,255,0.75)"
                                        : tpl.style.accentColor,
                                  }}
                                  className="h-1 w-5 rounded-full"
                                />
                              )}
                            </div>
                            <div className="space-y-1">
                              <div
                                style={{
                                  backgroundColor:
                                    tpl.style.tableStyle === "bold"
                                      ? tpl.style.primaryColor
                                      : tpl.style.tableStyle === "minimal"
                                        ? "transparent"
                                        : tpl.style.accentColor,
                                  borderBottom:
                                    tpl.style.tableStyle === "minimal"
                                      ? `1px solid ${tpl.style.primaryColor}`
                                      : undefined,
                                }}
                                className="h-1.5 w-full rounded-xs"
                              />
                              <div
                                style={{
                                  backgroundColor: tpl.style.surfaceTint,
                                }}
                                className="h-1.5 w-4/5 rounded-xs"
                              />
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
                        <div className="flex items-center justify-between pt-1 border-t border-border/60">
                          <span className="text-[10px] text-ink-muted capitalize">
                            {tpl.style.fontFamily} · {tpl.style.headerLayout}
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
                        className="min-h-[34px] px-3 rounded-lg bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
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

                {/* Typography, Header Layout & Table Style */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-ink-muted">
                      Typography
                    </span>
                    <select
                      value={draftStyle.fontFamily}
                      onChange={(e) =>
                        patchStyle({
                          fontFamily: e.target.value as InvoiceFontFamily,
                        })
                      }
                      className="w-full min-h-[38px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                    >
                      <option value="sans">Modern Sans</option>
                      <option value="serif">Editorial Serif</option>
                      <option value="mono">Technical Mono</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-ink-muted">
                      Header Layout
                    </span>
                    <select
                      value={draftStyle.headerLayout}
                      onChange={(e) =>
                        patchStyle({
                          headerLayout: e.target.value as InvoiceHeaderLayout,
                        })
                      }
                      className="w-full min-h-[38px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                    >
                      <option value="split">Split Header</option>
                      <option value="banner">Full Color Banner</option>
                      <option value="centered">Centered Letterhead</option>
                      <option value="sidebar">Left Accent Bar</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-ink-muted">
                      Table Style
                    </span>
                    <select
                      value={draftStyle.tableStyle}
                      onChange={(e) =>
                        patchStyle({
                          tableStyle: e.target.value as InvoiceTableStyle,
                        })
                      }
                      className="w-full min-h-[38px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                    >
                      <option value="striped">Zebra Striped</option>
                      <option value="bordered">Full Grid Border</option>
                      <option value="minimal">Minimal Hairline</option>
                      <option value="bold">Bold Brand Header</option>
                    </select>
                  </label>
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
                    Visible Sections
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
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
                      ] as const
                    ).map((toggle) => (
                      <label
                        key={toggle.key}
                        className="min-h-[34px] rounded-lg bg-surface border border-border px-2.5 flex items-center justify-between text-[11px] font-medium text-ink cursor-pointer"
                      >
                        <span>{toggle.label}</span>
                        <input
                          type="checkbox"
                          checked={draftStyle[toggle.key]}
                          onChange={(e) =>
                            patchStyle({ [toggle.key]: e.target.checked })
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: LIVE WYSIWYG PREVIEW */}
          {editorTab === "preview" && (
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
              }}
              profile={profile}
              style={draftStyle}
              locale={locale}
            />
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

      {/* Mark Paid -> Wallet Bridge Sheet */}
      <BottomSheet
        open={Boolean(markPaidTarget)}
        onClose={() => setMarkPaidTarget(null)}
        title="Mark Invoice Paid"
        description={
          markPaidTarget
            ? `${markPaidTarget.invoiceNumber} · ${markPaidTarget.clientSnapshot.name}`
            : undefined
        }
      >
        {markPaidTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-canvas border border-border p-3.5 text-center">
              <p className="text-xs text-ink-muted">Invoice Amount</p>
              <PrivacyAmount
                paise={markPaidTarget.grandTotal}
                className="text-xl font-bold text-income mt-0.5"
              />
            </div>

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

            <button
              type="button"
              onClick={() => void handleConfirmMarkPaid()}
              className="w-full min-h-[48px] rounded-2xl bg-income text-white font-display text-sm font-semibold cursor-pointer"
            >
              Confirm Paid
            </button>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}
