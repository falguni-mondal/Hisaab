import type {
  BusinessProfile,
  Invoice,
  InvoiceTemplate,
  InvoiceTemplateStyle,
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
} as const;

export const BUILT_IN_INVOICE_TEMPLATES: readonly BuiltInInvoiceTemplate[] = [
  {
    id: "modern-teal",
    name: "Modern Teal",
    category: "Modern",
    description: "Hisaab signature split header with crisp teal & navy contrast",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#0D9488",
      accentColor: "#132238",
      surfaceTint: "#F3FAF9",
      fontFamily: "sans",
      headerLayout: "split",
      tableStyle: "striped",
    },
  },
  {
    id: "classic-gst",
    name: "Classic GST",
    category: "GST",
    description: "Traditional Indian GST tax ledger with full bordered grid",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#1E3A5F",
      accentColor: "#0F172A",
      surfaceTint: "#F8FAFC",
      fontFamily: "sans",
      headerLayout: "split",
      tableStyle: "bordered",
    },
  },
  {
    id: "executive-navy",
    name: "Executive Navy",
    category: "Executive",
    description: "Full-bleed dark navy banner with gold-slate boardroom polish",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#172554",
      accentColor: "#B45309",
      surfaceTint: "#F8FAFC",
      fontFamily: "sans",
      headerLayout: "banner",
      tableStyle: "bold",
    },
  },
  {
    id: "minimalist-mono",
    name: "Minimalist Mono",
    category: "Minimal",
    description: "Architectural monospace layout with whisper-light hairlines",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#18181B",
      accentColor: "#3F3F46",
      surfaceTint: "#FAFAFA",
      fontFamily: "mono",
      headerLayout: "split",
      tableStyle: "minimal",
    },
  },
  {
    id: "editorial-serif",
    name: "Editorial Serif",
    category: "Executive",
    description: "Centered serif letterhead on warm ivory for boutiques & law",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#44403C",
      accentColor: "#92400E",
      surfaceTint: "#FAF8F5",
      fontFamily: "serif",
      headerLayout: "centered",
      tableStyle: "minimal",
    },
  },
  {
    id: "emerald-ledger",
    name: "Emerald Ledger",
    category: "GST",
    description: "Accounting-first forest emerald banner with clean striped rows",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#047857",
      accentColor: "#064E3B",
      surfaceTint: "#ECFDF5",
      fontFamily: "sans",
      headerLayout: "banner",
      tableStyle: "striped",
    },
  },
  {
    id: "coral-creative",
    name: "Coral Creative",
    category: "Creative",
    description: "Studio sidebar accent for designers, agencies & freelancers",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#E11D48",
      accentColor: "#1E293B",
      surfaceTint: "#FFF1F2",
      fontFamily: "sans",
      headerLayout: "sidebar",
      tableStyle: "minimal",
    },
  },
  {
    id: "corporate-slate",
    name: "Corporate Slate",
    category: "Executive",
    description: "High-density enterprise slate with structured bordered cells",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#334155",
      accentColor: "#0F172A",
      surfaceTint: "#F1F5F9",
      fontFamily: "sans",
      headerLayout: "sidebar",
      tableStyle: "bordered",
    },
  },
  {
    id: "luxury-gold",
    name: "Luxury Gold",
    category: "Creative",
    description: "Obsidian & champagne gold centered serif for premium brands",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#A16207",
      accentColor: "#1C1917",
      surfaceTint: "#FEFCE8",
      fontFamily: "serif",
      headerLayout: "centered",
      tableStyle: "bold",
    },
  },
  {
    id: "bold-indigo",
    name: "Bold Indigo",
    category: "Modern",
    description: "Electric indigo banner built for SaaS, tech & product teams",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#4338CA",
      accentColor: "#1E1B4B",
      surfaceTint: "#EEF2FF",
      fontFamily: "sans",
      headerLayout: "banner",
      tableStyle: "striped",
    },
  },
  {
    id: "terracotta-craft",
    name: "Terracotta Craft",
    category: "Creative",
    description: "Warm terracotta sidebar & sand tint for D2C and artisan shops",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#C2410C",
      accentColor: "#431407",
      surfaceTint: "#FFF7ED",
      fontFamily: "serif",
      headerLayout: "sidebar",
      tableStyle: "striped",
    },
  },
  {
    id: "compact-retail",
    name: "Compact Retail",
    category: "Retail",
    description: "High-clarity retail & wholesale bill with bold monospace totals",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#0369A1",
      accentColor: "#0C4A6E",
      surfaceTint: "#F0F9FF",
      fontFamily: "mono",
      headerLayout: "split",
      tableStyle: "bordered",
    },
  },
  {
    id: "midnight-obsidian",
    name: "Midnight Obsidian",
    category: "Executive",
    description: "Obsidian black hero banner with electric cyan-slate contrast",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#0F172A",
      accentColor: "#0284C7",
      surfaceTint: "#F8FAFC",
      fontFamily: "sans",
      headerLayout: "banner",
      tableStyle: "bold",
    },
  },
  {
    id: "royal-saffron",
    name: "Royal Saffron",
    category: "Creative",
    description: "Regal Indian marigold & deep maroon editorial letterhead",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#9A3412",
      accentColor: "#D97706",
      surfaceTint: "#FFFBEB",
      fontFamily: "serif",
      headerLayout: "centered",
      tableStyle: "striped",
    },
  },
  {
    id: "nordic-frost",
    name: "Nordic Frost",
    category: "Minimal",
    description: "Scandinavian glacier blue architectural grid with airy spacing",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#1D4ED8",
      accentColor: "#1E293B",
      surfaceTint: "#EFF6FF",
      fontFamily: "sans",
      headerLayout: "split",
      tableStyle: "minimal",
    },
  },
  {
    id: "atelier-emerald",
    name: "Atelier Emerald",
    category: "Creative",
    description: "Botanical forest ribbon paired with warm antique gold accents",
    style: {
      ...BASE_TOGGLES,
      primaryColor: "#065F46",
      accentColor: "#B45309",
      surfaceTint: "#F0FDF4",
      fontFamily: "serif",
      headerLayout: "sidebar",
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
  { label: "Gold", primary: "#A16207", accent: "#1C1917", tint: "#FEFCE8" },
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
): InvoiceTemplateStyle {
  if (invoice?.styleSnapshot) {
    return {
      ...BUILT_IN_INVOICE_TEMPLATES[0].style,
      ...invoice.styleSnapshot,
    };
  }

  const targetId =
    invoice?.templateId ||
    profile?.defaultTemplateId ||
    DEFAULT_INVOICE_TEMPLATE_ID;

  const customMatch = customTemplates?.find(
    (t) => t.id === targetId && t.deletedAt === null
  );
  if (customMatch) {
    return { ...BUILT_IN_INVOICE_TEMPLATES[0].style, ...customMatch.style };
  }

  const builtIn = getBuiltInTemplateById(targetId);
  return {
    ...builtIn.style,
    documentTitle:
      invoice && !invoice.gstEnabled ? "INVOICE" : builtIn.style.documentTitle,
  };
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
 * Resizes uploaded images to fit within 420x180px preserving aspect ratio and
 * outputs a lightweight PNG dataURL (safe for Dexie, PDF, DOCX, and Print).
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

  // PNG preserves transparency cleanly for @react-pdf/renderer & docx ImageRun
  return canvas.toDataURL("image/png");
}
