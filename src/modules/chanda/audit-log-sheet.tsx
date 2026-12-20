"use client";

import { useMemo, useState } from "react";
import { History } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { cn } from "@/lib/utils";
import type { ChandaAuditLog } from "@/types/hisaab";

interface AuditLogSheetProps {
  open: boolean;
  onClose: () => void;
  bookTitle: string;
  logs: readonly ChandaAuditLog[];
}

const ACTION_BADGES: Record<string, { label: string; tone: string }> = {
  create_book: { label: "Book", tone: "bg-accent/15 text-accent" },
  add_entry: { label: "Added", tone: "bg-income/15 text-income" },
  rapid_add: { label: "Walk-in", tone: "bg-income/15 text-income" },
  collect: { label: "Collected", tone: "bg-income/15 text-income" },
  edit_entry: { label: "Edited", tone: "bg-warning/15 text-warning" },
  reorder: { label: "Reordered", tone: "bg-accent/15 text-accent" },
  delete_entry: { label: "Deleted", tone: "bg-expense/15 text-expense" },
};

function formatTimestamp(ms: number): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function AuditLogSheet({
  open,
  onClose,
  bookTitle,
  logs,
}: AuditLogSheetProps) {
  const [filter, setFilter] = useState<"all" | "collect" | "edits">("all");

  const filtered = useMemo(() => {
    return logs.filter((log) => {
      if (filter === "all") return true;
      if (filter === "collect") {
        return log.action === "collect" || log.action === "rapid_add";
      }
      return (
        log.action === "edit_entry" ||
        log.action === "delete_entry" ||
        log.action === "reorder"
      );
    });
  }, [logs, filter]);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Transparency Audit Log"
      description={`${bookTitle} · Timestamped committee history`}
      className="md:max-w-xl"
    >
      <div className="space-y-3.5">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "all", label: `All (${logs.length})` },
              { id: "collect", label: "Collections" },
              { id: "edits", label: "Edits & Reorders" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={cn(
                "min-h-[36px] px-3 rounded-full text-xs font-semibold transition-colors cursor-pointer",
                filter === item.id
                  ? "bg-accent text-white"
                  : "bg-canvas border border-border text-ink-muted hover:text-ink"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center space-y-2">
            <History className="h-6 w-6 text-ink-muted mx-auto opacity-60" />
            <p className="text-xs text-ink-muted">No audit events recorded yet.</p>
          </div>
        ) : (
          <ol className="space-y-2">
            {filtered.map((log) => {
              const badge = ACTION_BADGES[log.action] ?? {
                label: log.action,
                tone: "bg-canvas text-ink-muted",
              };
              return (
                <li
                  key={log.id}
                  className="rounded-2xl bg-canvas border border-border p-3 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                        badge.tone
                      )}
                    >
                      {badge.label}
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {formatTimestamp(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-ink leading-relaxed">{log.summary}</p>
                  <p className="text-[11px] text-ink-muted">
                    Actor: <span className="font-medium text-ink">{log.actorName}</span>
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </BottomSheet>
  );
}