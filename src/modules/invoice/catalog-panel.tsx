"use client";

import { useState } from "react";
import {
  FilePlus2,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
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
import { INDIAN_STATES } from "@/modules/invoice/gst-engine";
import type { InvoiceClient, InvoiceProduct, Paise } from "@/types/hisaab";

function stateNameOf(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? "West Bengal";
}

interface ClientsDirectoryProps {
  clients: InvoiceClient[];
  defaultStateCode: string;
  onCreateInvoiceForClient: (client: InvoiceClient) => void;
}

export function ClientsDirectory({
  clients,
  defaultStateCode,
  onCreateInvoiceForClient,
}: ClientsDirectoryProps) {
  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceClient | null>(null);

  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [stateCode, setStateCode] = useState(defaultStateCode);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  const filtered = clients.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.gstin.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q)
    );
  });

  const openNew = () => {
    setEditing(null);
    setName("");
    setGstin("");
    setStateCode(defaultStateCode);
    setPhone("");
    setEmail("");
    setAddress("");
    setClientError(null);
    setSheetOpen(true);
  };

  const openEdit = (c: InvoiceClient) => {
    setEditing(c);
    setName(c.name);
    setGstin(c.gstin);
    setStateCode(c.stateCode || defaultStateCode);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setClientError(null);
    setSheetOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setClientError("Enter a client or company name.");
      return;
    }
    setClientError(null);
    const db = getLocalDb();
    const payload = {
      name: name.trim(),
      gstin: gstin.trim().toUpperCase(),
      stateCode,
      stateName: stateNameOf(stateCode),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
    };

    if (editing) {
      await db.clients.update(editing.id, {
        ...payload,
        ...touchSyncMeta(),
      });
    } else {
      await db.clients.add({
        ...createSyncMeta(),
        ...payload,
      });
    }
    setSheetOpen(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved clients, GSTIN, phone..."
            className="w-full min-h-[42px] rounded-xl bg-surface border border-border pl-9 pr-3 text-xs text-ink"
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="min-h-[42px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Add Client
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-dashed border-border p-8 text-center space-y-2">
          <div className="mx-auto h-10 w-10 rounded-xl bg-accent/12 text-accent flex items-center justify-center">
            <Users className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-ink">
            {clients.length === 0
              ? "No saved clients yet"
              : "No clients match your search"}
          </p>
          <p className="text-xs text-ink-muted">
            Save repeat customers here (or auto-save while invoicing) for 1-tap GSTIN &amp; address autofill.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filtered.map((client) => (
            <div
              key={client.id}
              className="rounded-2xl bg-surface border border-border p-3.5 flex flex-col justify-between gap-2.5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-ink">
                    {client.name}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-canvas border border-border font-mono text-[10px] text-ink-muted shrink-0">
                    {client.stateCode} · {client.stateName}
                  </span>
                </div>
                {client.gstin && (
                  <p className="font-mono text-[11px] text-accent mt-0.5">
                    GSTIN: {client.gstin}
                  </p>
                )}
                {(client.phone || client.email) && (
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    {[client.phone, client.email].filter(Boolean).join(" · ")}
                  </p>
                )}
                {client.address && (
                  <p className="text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                    {client.address}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => onCreateInvoiceForClient(client)}
                  className="min-h-[34px] px-3 rounded-lg bg-accent/12 text-accent text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="h-3.5 w-3.5" /> New Invoice
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(client)}
                    aria-label="Edit client"
                    className="p-1.5 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void softDeleteRecord(getLocalDb().clients, client.id)
                    }
                    aria-label="Delete client"
                    className="p-1.5 rounded-lg text-ink-muted hover:text-expense cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? "Edit Client" : "Add Client"}
        description="Reusable client details for 1-tap invoice autofill."
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (clientError) setClientError(null);
            }}
            placeholder="Client / Company Name"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              placeholder="GSTIN (optional)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink uppercase"
            />
            <select
              value={stateCode}
              onChange={(e) => setStateCode(e.target.value)}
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
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone (optional)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email (optional)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
          </div>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Billing address (optional)"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          />
          {clientError && (
            <p className="text-xs font-medium text-expense">{clientError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editing ? "Update Client" : "Save Client"}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}

interface ProductsCatalogProps {
  products: InvoiceProduct[];
}

export function ProductsCatalog({ products }: ProductsCatalogProps) {
  const [search, setSearch] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<InvoiceProduct | null>(null);

  const [name, setName] = useState("");
  const [hsnSac, setHsnSac] = useState("");
  const [unitPrice, setUnitPrice] = useState<Paise>(0);
  const [gstRate, setGstRate] = useState<number>(18);
  const [unit, setUnit] = useState("pcs");
  const [productError, setProductError] = useState<string | null>(null);

  const filtered = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) || p.hsnSac.toLowerCase().includes(q)
    );
  });

  const openNew = () => {
    setEditing(null);
    setName("");
    setHsnSac("");
    setUnitPrice(0);
    setGstRate(18);
    setUnit("pcs");
    setProductError(null);
    setSheetOpen(true);
  };

  const openEdit = (p: InvoiceProduct) => {
    setEditing(p);
    setName(p.name);
    setHsnSac(p.hsnSac);
    setUnitPrice(p.unitPrice);
    setGstRate(p.gstRate);
    setUnit(p.unit || "pcs");
    setProductError(null);
    setSheetOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setProductError("Enter a product or service name.");
      return;
    }
    setProductError(null);
    const db = getLocalDb();
    const payload = {
      name: name.trim(),
      hsnSac: hsnSac.trim(),
      unitPrice,
      gstRate,
      unit: unit.trim() || "pcs",
    };

    if (editing) {
      await db.products.update(editing.id, {
        ...payload,
        ...touchSyncMeta(),
      });
    } else {
      await db.products.add({
        ...createSyncMeta(),
        ...payload,
      });
    }
    setSheetOpen(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved items, services, HSN/SAC..."
            className="w-full min-h-[42px] rounded-xl bg-surface border border-border pl-9 pr-3 text-xs text-ink"
          />
        </div>
        <button
          type="button"
          onClick={openNew}
          className="min-h-[42px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Add Item
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-dashed border-border p-8 text-center space-y-2">
          <div className="mx-auto h-10 w-10 rounded-xl bg-accent/12 text-accent flex items-center justify-center">
            <Package className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-ink">
            {products.length === 0
              ? "No catalog items yet"
              : "No items match your search"}
          </p>
          <p className="text-xs text-ink-muted">
            Save frequently billed products or services with default HSN/SAC, rate, and GST% for 1-tap invoice insertion.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-surface border border-border p-3.5 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-ink truncate">
                  {item.name}
                </h3>
                <p className="text-[11px] text-ink-muted font-mono mt-0.5">
                  {item.hsnSac ? `HSN: ${item.hsnSac} · ` : ""}GST{" "}
                  {item.gstRate}% · per {item.unit || "pcs"}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <PrivacyAmount
                  paise={item.unitPrice}
                  className="text-sm font-bold text-accent"
                />
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  aria-label="Edit item"
                  className="p-1.5 rounded-lg text-ink-muted hover:text-ink cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void softDeleteRecord(getLocalDb().products, item.id)
                  }
                  aria-label="Delete item"
                  className="p-1.5 rounded-lg text-ink-muted hover:text-expense cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? "Edit Catalog Item" : "Add Product / Service"}
        description="1-tap insertion into any invoice with HSN/SAC, rate, and GST%."
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (productError) setProductError(null);
            }}
            placeholder="Product / Service Name"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={hsnSac}
              onChange={(e) => setHsnSac(e.target.value)}
              placeholder="HSN / SAC Code"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
            />
            <input
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Unit (pcs, hrs, kg)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <MoneyInput
              valuePaise={unitPrice}
              onChangePaise={setUnitPrice}
              placeholder="Default Rate"
            />
            <select
              value={gstRate}
              onChange={(e) => setGstRate(Number(e.target.value))}
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
            >
              {[0, 5, 12, 18, 28].map((r) => (
                <option key={r} value={r}>
                  GST {r}%
                </option>
              ))}
            </select>
          </div>
          {productError && (
            <p className="text-xs font-medium text-expense">{productError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editing ? "Update Item" : "Save to Catalog"}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
