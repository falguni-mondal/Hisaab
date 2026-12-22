import type {
  BusinessProfile,
  Invoice,
  InvoiceCornerStyle,
  InvoiceHeaderAlign,
  InvoiceHeaderVariant,
  InvoiceLogoBackdrop,
  InvoicePageFrame,
  InvoiceTemplate,
  InvoiceTemplateStyle,
  InvoiceTotalsStyle,
} from "@/types/hisaab";

export interface BuiltInInvoiceTemplate {
  id: string;
  name: string;
  category: "Modern" | "GST" | "Executive" | "Minimal" | "Creative" | "Retail";
  description: string;
  style: InvoiceTemplateStyle;
}

export const DEFAULT_INVOICE_TEMPLATE_ID = "modern-teal";

const BASE_TOGGLES = {
  documentTitle: "TAX INVOICE",
  footerNote: "Thank you for your business!",
  showLogo: true,
  showGstin: true,
  showHsn: true,
  showUpiQr: true,
  showAmountInWords: true,
  showBankDetails: true,
  showSignature: true,
  showNotes: true,
  logoBackdrop: "none" as InvoiceLogoBackdrop,
  showWatermark: false,
} as const;

export const BUILT_IN_INVOICE_TEMPLATES: readonly BuiltInInvoiceTemplate[] = [
  {
    id: "modern-teal",
    name: "Modern Teal",
    category: "Modern",
    description: "Clean Swiss split header, gradient top bar & crisp teal contrast",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#0D9488",
      accentColor: "#132238",
      surfaceTint: "#F3FAF9",
      fontFamily: "sans",
      headerLayout: "split",
      headerVariant: "clean",
      headerAlign: "split",
      pageFrame: "top-bar",
      totalsStyle: "filled",
      cornerStyle: "rounded",
      tableStyle: "striped",
    },
  },
  {
    id: "classic-gst",
    name: "Classic GST",
    category: "GST",
    description: "Chartered-accountant framed header & full bordered tax grid",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#1E3A5F",
      accentColor: "#0F172A",
      surfaceTint: "#F8FAFC",
      fontFamily: "sans",
      headerLayout: "split",
      headerVariant: "outlined",
      headerAlign: "split",
      pageFrame: "editorial-border",
      totalsStyle: "outlined",
      cornerStyle: "sharp",
      tableStyle: "bordered",
    },
  },
  {
    id: "executive-navy",
    name: "Executive Navy",
    category: "Executive",
    description: "Full-bleed dark navy hero banner with warm gold accents",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#172554",
      accentColor: "#B45309",
      surfaceTint: "#F8FAFC",
      fontFamily: "sans",
      headerLayout: "banner",
      headerVariant: "filled",
      headerAlign: "split",
      pageFrame: "none",
      totalsStyle: "filled",
      cornerStyle: "rounded",
      tableStyle: "bold",
    },
  },
  {
    id: "minimalist-mono",
    name: "Swiss Minimal",
    category: "Minimal",
    description: "Left-aligned architectural monospace inspired by Linear & Vercel",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#18181B",
      accentColor: "#3F3F46",
      surfaceTint: "#FAFAFA",
      fontFamily: "mono",
      headerLayout: "split",
      headerVariant: "clean",
      headerAlign: "left",
      pageFrame: "none",
      totalsStyle: "minimal",
      cornerStyle: "sharp",
      tableStyle: "minimal",
    },
  },
  {
    id: "editorial-serif",
    name: "Atelier Ivory",
    category: "Executive",
    description: "Centered serif letterhead with double museum frame & watermark",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#44403C",
      accentColor: "#92400E",
      surfaceTint: "#FAF8F5",
      fontFamily: "serif",
      headerLayout: "centered",
      headerVariant: "tinted",
      headerAlign: "center",
      pageFrame: "editorial-border",
      totalsStyle: "minimal",
      cornerStyle: "sharp",
      tableStyle: "minimal",
      showWatermark: true,
    },
  },
  {
    id: "emerald-ledger",
    name: "Emerald Ledger",
    category: "GST",
    description: "Filled emerald hero with geometric corner accent & striped rows",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#047857",
      accentColor: "#064E3B",
      surfaceTint: "#ECFDF5",
      fontFamily: "sans",
      headerLayout: "banner",
      headerVariant: "filled",
      headerAlign: "split",
      pageFrame: "corner-accent",
      totalsStyle: "filled",
      cornerStyle: "rounded",
      tableStyle: "striped",
    },
  },
  {
    id: "coral-creative",
    name: "Coral Studio",
    category: "Creative",
    description: "Left-aligned agency folio with bold vertical studio ribbon",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#E11D48",
      accentColor: "#1E293B",
      surfaceTint: "#FFF1F2",
      fontFamily: "sans",
      headerLayout: "sidebar",
      headerVariant: "clean",
      headerAlign: "left",
      pageFrame: "ribbon",
      totalsStyle: "outlined",
      cornerStyle: "soft",
      tableStyle: "minimal",
    },
  },
  {
    id: "corporate-slate",
    name: "Corporate Slate",
    category: "Executive",
    description: "Outlined enterprise header with side ribbon & crisp data grid",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#334155",
      accentColor: "#0F172A",
      surfaceTint: "#F1F5F9",
      fontFamily: "sans",
      headerLayout: "sidebar",
      headerVariant: "outlined",
      headerAlign: "split",
      pageFrame: "ribbon",
      totalsStyle: "filled",
      cornerStyle: "sharp",
      tableStyle: "bordered",
    },
  },
  {
    id: "luxury-gold",
    name: "Obsidian & Gold",
    category: "Creative",
    description: "Centered black-tie gold banner with double editorial border",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#1C1917",
      accentColor: "#B45309",
      surfaceTint: "#FEFCE8",
      fontFamily: "serif",
      headerLayout: "centered",
      headerVariant: "filled",
      headerAlign: "center",
      pageFrame: "editorial-border",
      totalsStyle: "outlined",
      cornerStyle: "sharp",
      tableStyle: "bold",
      showWatermark: true,
    },
  },
  {
    id: "bold-indigo",
    name: "Electric Indigo",
    category: "Modern",
    description: "SaaS-grade indigo hero with soft cards & geometric corner accent",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#4338CA",
      accentColor: "#1E1B4B",
      surfaceTint: "#EEF2FF",
      fontFamily: "sans",
      headerLayout: "banner",
      headerVariant: "filled",
      headerAlign: "split",
      pageFrame: "corner-accent",
      totalsStyle: "filled",
      cornerStyle: "soft",
      tableStyle: "striped",
    },
  },
  {
    id: "terracotta-craft",
    name: "Terracotta Craft",
    category: "Creative",
    description: "Warm tinted left-aligned craft bill with terracotta side ribbon",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#C2410C",
      accentColor: "#431407",
      surfaceTint: "#FFF7ED",
      fontFamily: "serif",
      headerLayout: "sidebar",
      headerVariant: "tinted",
      headerAlign: "left",
      pageFrame: "ribbon",
      totalsStyle: "outlined",
      cornerStyle: "soft",
      tableStyle: "striped",
    },
  },
  {
    id: "compact-retail",
    name: "Retail Express",
    category: "Retail",
    description: "Sharp outlined retail bill with high-contrast monospace totals",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#0369A1",
      accentColor: "#0C4A6E",
      surfaceTint: "#F0F9FF",
      fontFamily: "mono",
      headerLayout: "split",
      headerVariant: "outlined",
      headerAlign: "split",
      pageFrame: "top-bar",
      totalsStyle: "filled",
      cornerStyle: "sharp",
      tableStyle: "bordered",
    },
  },
  {
    id: "midnight-obsidian",
    name: "Midnight Obsidian",
    category: "Executive",
    description: "Obsidian left-aligned hero banner with electric sky highlight",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#0F172A",
      accentColor: "#0284C7",
      surfaceTint: "#F8FAFC",
      fontFamily: "sans",
      headerLayout: "banner",
      headerVariant: "filled",
      headerAlign: "left",
      pageFrame: "top-bar",
      totalsStyle: "filled",
      cornerStyle: "sharp",
      tableStyle: "bold",
    },
  },
  {
    id: "royal-saffron",
    name: "Royal Saffron",
    category: "Creative",
    description: "Outlined deep-maroon centered letterhead with marigold rules",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#9A3412",
      accentColor: "#D97706",
      surfaceTint: "#FFFBEB",
      fontFamily: "serif",
      headerLayout: "centered",
      headerVariant: "outlined",
      headerAlign: "center",
      pageFrame: "editorial-border",
      totalsStyle: "outlined",
      cornerStyle: "rounded",
      tableStyle: "striped",
      showWatermark: true,
    },
  },
  {
    id: "nordic-frost",
    name: "Nordic Frost",
    category: "Minimal",
    description: "Airy glacier-blue Swiss minimalism with corner accent & hairline totals",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#1D4ED8",
      accentColor: "#1E293B",
      surfaceTint: "#EFF6FF",
      fontFamily: "sans",
      headerLayout: "split",
      headerVariant: "clean",
      headerAlign: "split",
      pageFrame: "corner-accent",
      totalsStyle: "minimal",
      cornerStyle: "soft",
      tableStyle: "minimal",
    },
  },
  {
    id: "atelier-emerald",
    name: "Botanical Atelier",
    category: "Creative",
    description: "Tinted forest-emerald centered serif with antique gold ribbon",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#065F46",
      accentColor: "#B45309",
      surfaceTint: "#F0FDF4",
      fontFamily: "serif",
      headerLayout: "sidebar",
      headerVariant: "tinted",
      headerAlign: "center",
      pageFrame: "ribbon",
      totalsStyle: "filled",
      cornerStyle: "rounded",
      tableStyle: "bold",
    },
  },
];

export const COLOR_PRESET_SWATCHES = [
  { label: "Teal", primary: "#0D9488", accent: "#132238", tint: "#F3FAF9" },
  { label: "Navy", primary: "#172554", accent: "#B45309", tint: "#F8FAFC" },
  { label: "Emerald", primary: "#047857", accent: "#064E3B", tint: "#ECFDF5" },
  { label: "Indigo", primary: "#4338CA", accent: "#1E1B4B", tint: "#EEF2FF" },
  { label: "Coral", primary: "#E11D48", accent: "#1E293B", tint: "#FFF1F2" },
  { label: "Gold", primary: "#1C1917", accent: "#B45309", tint: "#FEFCE8" },
  { label: "Saffron", primary: "#9A3412", accent: "#D97706", tint: "#FFFBEB" },
  { label: "Obsidian", primary: "#0F172A", accent: "#0284C7", tint: "#F8FAFC" },
] as const;

export const DOCUMENT_TITLE_PRESETS = [
  "TAX INVOICE",
  "INVOICE",
  "PROFORMA INVOICE",
  "ESTIMATE",
  "RECEIPT",
] as const;

/**
 * Normalizes any InvoiceTemplateStyle (including older saved snapshots without
 * the new granular fields) so every renderer has guaranteed concrete design tokens.
 */
export interface ResolvedInvoiceDesignTokens extends InvoiceTemplateStyle {
  headerVariant: InvoiceHeaderVariant;
  headerAlign: InvoiceHeaderAlign;
  pageFrame: InvoicePageFrame;
  totalsStyle: InvoiceTotalsStyle;
  cornerStyle: InvoiceCornerStyle;
  logoBackdrop: InvoiceLogoBackdrop;
  showWatermark: boolean;
}

export function normalizeInvoiceStyle(
  style: InvoiceTemplateStyle
): ResolvedInvoiceDesignTokens {
  const headerVariant: InvoiceHeaderVariant =
    style.headerVariant ??
    (style.headerLayout === "banner"
      ? "filled"
      : style.headerLayout === "centered"
        ? "tinted"
        : "clean");

  const headerAlign: InvoiceHeaderAlign =
    style.headerAlign ??
    (style.headerLayout === "centered" ? "center" : "split");

  const pageFrame: InvoicePageFrame =
    style.pageFrame ??
    (style.headerLayout === "sidebar"
      ? "ribbon"
      : style.headerLayout === "split"
        ? "top-bar"
        : "none");

  const totalsStyle: InvoiceTotalsStyle = style.totalsStyle ?? "filled";
  const cornerStyle: InvoiceCornerStyle = style.cornerStyle ?? "rounded";
  const logoBackdrop: InvoiceLogoBackdrop = style.logoBackdrop ?? "none";
  const showWatermark = style.showWatermark ?? false;

  return {
    ...style,
    headerVariant,
    headerAlign,
    pageFrame,
    totalsStyle,
    cornerStyle,
    logoBackdrop,
    showWatermark,
  };
}

export function getBuiltInTemplateById(id?: string): BuiltInInvoiceTemplate {
  return (
    BUILT_IN_INVOICE_TEMPLATES.find((t) => t.id === id) ??
    BUILT_IN_INVOICE_TEMPLATES[0]
  );
}

/**
 * Resolves the effective InvoiceTemplateStyle for any invoice,
 * guaranteeing backward compatibility for older invoices without styleSnapshot.
 */
export function resolveInvoiceStyle(
  invoice?: Pick<Invoice, "templateId" | "styleSnapshot" | "gstEnabled"> | null,
  profile?: Pick<BusinessProfile, "defaultTemplateId"> | null,
  customTemplates?: readonly InvoiceTemplate[]
): ResolvedInvoiceDesignTokens {
  if (invoice?.styleSnapshot) {
    return normalizeInvoiceStyle({
      ...BUILT_IN_INVOICE_TEMPLATES[0].style,
      ...invoice.styleSnapshot,
    });
  }

  const targetId =
    invoice?.templateId ||
    profile?.defaultTemplateId ||
    DEFAULT_INVOICE_TEMPLATE_ID;

  const customMatch = customTemplates?.find(
    (t) => t.id === targetId && t.deletedAt === null
  );
  if (customMatch) {
    return normalizeInvoiceStyle({
      ...BUILT_IN_INVOICE_TEMPLATES[0].style,
      ...customMatch.style,
    });
  }

  const builtIn = getBuiltInTemplateById(targetId);
  return normalizeInvoiceStyle({
    ...builtIn.style,
    documentTitle:
      invoice && !invoice.gstEnabled ? "INVOICE" : builtIn.style.documentTitle,
  });
}

export function getTemplateNameById(
  templateId?: string,
  customTemplates?: readonly InvoiceTemplate[]
): string {
  if (!templateId) return BUILT_IN_INVOICE_TEMPLATES[0].name;
  const custom = customTemplates?.find((t) => t.id === templateId);
  if (custom) return custom.name;
  return getBuiltInTemplateById(templateId).name;
}

/**
 * Client-side HTML5 Canvas logo compressor.
 * Resizes uploaded images to fit within 420x180px preserving full alpha transparency
 * and outputs a lightweight PNG dataURL (safe for Dexie, PDF, DOCX, and Print).
 */
export async function compressLogoFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, WebP, or SVG).");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Logo file must be under 10 MB.");
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Unsupported image format."));
    el.src = dataUrl;
  });

  const maxW = 420;
  const maxH = 180;
  const scale = Math.min(1, maxW / img.width, maxH / img.height);
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  ctx.clearRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // PNG preserves alpha transparency cleanly for Preview, PDF, DOCX, and Print
  return canvas.toDataURL("image/png");
}
