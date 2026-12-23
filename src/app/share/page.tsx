"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api-fetch";
import { formatCurrency } from "@/lib/money";
import { formatDisplayDate } from "@/lib/utils";

interface ShareRow {
  label: string;
  sublabel?: string;
  amountPaise: number;
  status?: string;
}

interface ShareSnapshotPayload {
  subtitle?: string;
  stats?: { label: string; valuePaise: number }[];
  rows?: ShareRow[];
}

interface ShareResponse {
  id: string;
  kind: "chanda" | "trip";
  title: string;
  totalAmountPaise: number;
  snapshot: ShareSnapshotPayload;
  updatedAt: number;
}

function ShareViewerInner() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");

  const [data, setData] = useState<ShareResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setError("No transparency link ID provided.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<ShareResponse>(
          `/api/share?id=${encodeURIComponent(id)}`
        );
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load report."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6">
        <p className="text-sm text-ink-muted">Loading transparency report...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-surface border border-border p-6 text-center space-y-2">
          <h1 className="font-display text-lg font-bold text-ink">
            Report Unavailable
          </h1>
          <p className="text-xs text-ink-muted">
            {error ?? "This transparency link could not be found."}
          </p>
        </div>
      </div>
    );
  }

  const stats = data.snapshot.stats ?? [];
  const rows = data.snapshot.rows ?? [];

  return (
    <main className="min-h-dvh bg-canvas text-ink py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-5">
        <header className="rounded-2xl bg-surface border border-border p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/12 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-accent">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified {data.kind === "chanda" ? "Collection" : "Trip"} Report
            </span>
            <span className="font-mono text-[11px] text-ink-muted">
              Updated {formatDisplayDate(data.updatedAt)}
            </span>
          </div>

          <h1 className="font-display text-2xl font-bold text-ink">
            {data.title}
          </h1>
          {data.snapshot.subtitle && (
            <p className="text-xs text-ink-muted">{data.snapshot.subtitle}</p>
          )}

          {stats.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2">
              {stats.map((s) => (
                <div key={s.label} className="rounded-xl bg-canvas p-3">
                  <div className="text-[11px] text-ink-muted">{s.label}</div>
                  <div className="font-mono text-base font-bold text-ink mt-0.5 tabular-money">
                    {formatCurrency(s.valuePaise, { omitZeroPaise: true })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </header>

        <section className="rounded-2xl bg-surface border border-border overflow-hidden shadow-xs">
          {rows.length === 0 ? (
            <p className="p-6 text-center text-xs text-ink-muted">
              No public line items included in this snapshot.
            </p>
          ) : (
            <ul className="divide-y divide-border/70">
              {rows.map((row, idx) => (
                <li
                  key={`${row.label}-${idx}`}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink truncate">
                      {row.label}
                    </p>
                    {row.sublabel && (
                      <p className="text-xs text-ink-muted truncate">
                        {row.sublabel}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-bold text-ink tabular-money">
                      {formatCurrency(row.amountPaise, { omitZeroPaise: true })}
                    </p>
                    {row.status && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-income">
                        <CheckCircle2 className="h-3 w-3" />
                        {row.status}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="text-center text-[11px] text-ink-muted">
          Read-only transparency ledger powered by{" "}
          <strong className="text-ink">Hisaab</strong>
        </footer>
      </div>
    </main>
  );
}

export default function SharePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6 text-sm text-ink-muted">
          Loading report...
        </div>
      }
    >
      <ShareViewerInner />
    </Suspense>
  );
}