"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CustomDropdownItem {
  id: string;
  label: string;
  sublabel?: string;
  icon?: ReactNode;
  selected?: boolean;
  disabled?: boolean;
  danger?: boolean;
  dividerBefore?: boolean;
  actionIcon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  onSelect: () => void;
}

interface CustomDropdownProps {
  /** Logical category name (never the name of an option) */
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  activeDot?: boolean;
  items: CustomDropdownItem[];
  align?: "left" | "right";
  disabled?: boolean;
  size?: "sm" | "md";
  variant?: "surface" | "canvas" | "accent";
  className?: string;
  buttonClassName?: string;
}

export function CustomDropdown({
  label,
  icon,
  badge,
  activeDot = false,
  items,
  align = "left",
  disabled = false,
  size = "md",
  variant = "surface",
  className,
  buttonClassName,
}: CustomDropdownProps) {
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuId = useId();

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const menuWidth = Math.min(270, Math.max(210, vw - margin * 2));
    const maxMenuHeight = Math.min(320, Math.floor(vh * 0.58));

    let left = align === "right" ? rect.right - menuWidth : rect.left;
    if (left + menuWidth > vw - margin) {
      left = vw - menuWidth - margin;
    }
    if (left < margin) {
      left = margin;
    }

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;

    if (openUpward) {
      setMenuStyle({
        position: "fixed",
        left,
        bottom: vh - rect.top + 6,
        width: menuWidth,
        maxHeight: Math.min(maxMenuHeight, spaceAbove - 6),
        zIndex: 70,
      });
    } else {
      setMenuStyle({
        position: "fixed",
        left,
        top: rect.bottom + 6,
        width: menuWidth,
        maxHeight: Math.min(maxMenuHeight, spaceBelow - 6),
        zIndex: 70,
      });
    }
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (
        e.type === "scroll" &&
        menuRef.current &&
        e.target instanceof Node &&
        menuRef.current.contains(e.target)
      ) {
        return;
      }
      updatePosition();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [open, updatePosition]);

  const triggerVariant =
    variant === "accent"
      ? "bg-accent text-accent-fg border-accent"
      : variant === "canvas"
        ? "bg-canvas text-ink border-border hover:border-accent/50"
        : "bg-surface text-ink border-border hover:border-accent/50";

  const triggerSize =
    size === "sm"
      ? "min-h-[34px] px-2.5 rounded-lg text-[11px]"
      : "min-h-[42px] px-3 rounded-xl text-xs";

  const menuPortal =
    open && menuStyle && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            data-lenis-prevent=""
            style={menuStyle}
            className="overflow-y-auto overscroll-contain rounded-2xl bg-surface border border-border shadow-xl p-1.5 space-y-0.5"
          >
            {items.map((item) => (
              <div key={item.id}>
                {item.dividerBefore && (
                  <div className="my-1 border-t border-border/70" />
                )}
                <div
                  className={cn(
                    "flex items-center gap-1 rounded-xl transition-colors",
                    item.selected
                      ? "bg-accent/12 text-ink"
                      : "hover:bg-canvas text-ink",
                    item.disabled && "opacity-40 pointer-events-none"
                  )}
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false);
                      item.onSelect();
                    }}
                    className={cn(
                      "flex-1 min-w-0 min-h-[38px] px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer",
                      item.danger ? "text-expense" : "text-ink"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {item.icon && (
                        <span className="shrink-0 flex items-center">
                          {item.icon}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div
                          className={cn(
                            "text-xs font-semibold truncate",
                            item.selected && "text-accent",
                            item.danger && "text-expense"
                          )}
                        >
                          {item.label}
                        </div>
                        {item.sublabel && (
                          <div className="text-[10px] text-ink-muted truncate font-mono">
                            {item.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    {item.selected && (
                      <Check className="h-3.5 w-3.5 text-accent shrink-0" />
                    )}
                  </button>

                  {item.onAction && item.actionIcon && (
                    <button
                      type="button"
                      aria-label={item.actionLabel || `Edit ${item.label}`}
                      title={item.actionLabel || `Edit ${item.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                        item.onAction?.();
                      }}
                      className="min-h-[34px] min-w-[34px] mr-1 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface border border-transparent hover:border-border cursor-pointer shrink-0"
                    >
                      {item.actionIcon}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>,
          document.body
        )
      : null;

  return (
    <div className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "border font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap select-none",
          triggerSize,
          triggerVariant,
          open && variant !== "accent" && "border-accent ring-2 ring-accent/20",
          buttonClassName
        )}
      >
        {icon && <span className="shrink-0 flex items-center">{icon}</span>}
        <span>{label}</span>
        {badge !== undefined && badge !== "" && (
          <span
            className={cn(
              "px-1.5 py-0.5 rounded-md font-mono text-[10px] leading-none",
              variant === "accent"
                ? "bg-white/20 text-white"
                : "bg-canvas text-ink-muted border border-border/70"
            )}
          >
            {badge}
          </span>
        )}
        {activeDot && (
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-accent shrink-0"
          />
        )}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-150",
            open && "rotate-180"
          )}
        />
      </button>

      {menuPortal}
    </div>
  );
}
