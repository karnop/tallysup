"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TallyLedger } from "@/lib/accounting";

interface LedgerComboboxProps {
  value: string;
  onChange: (val: string) => void;
  ledgers: TallyLedger[];
  placeholder?: string;
  className?: string;
}

export function LedgerCombobox({
  value,
  onChange,
  ledgers,
  placeholder,
  className = "",
}: LedgerComboboxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return ledgers.slice(0, 40);
    return ledgers
      .filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.parent.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [ledgers, value]);

  function updatePosition() {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 210 && rect.top > 210;
    setMenuPos({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 224) - 8),
      width: Math.max(rect.width, 224),
      openUp,
    });
  }

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  function selectLedger(name: string) {
    onChange(name);
    setOpen(false);
  }

  return (
    <>
      <input
        ref={inputRef}
        type="text"
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          setHighlightIdx(0);
          setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setHighlightIdx(0);
          if (!open) setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!open || filtered.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlightIdx((i) => Math.min(i + 1, filtered.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlightIdx((i) => Math.max(i - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const chosen = filtered[highlightIdx];
            if (chosen) selectLedger(chosen.name);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className={className}
      />

      {open && menuPos && filtered.length > 0 && (
        <div
          style={{
            position: "fixed",
            left: menuPos.left,
            width: menuPos.width,
            top: menuPos.openUp ? undefined : menuPos.top,
            bottom: menuPos.openUp ? window.innerHeight - menuPos.top : undefined,
          }}
          className="z-50 max-h-48 overflow-y-auto rounded-lg border border-border-subtle bg-surface-card p-1 shadow-lg"
        >
          {filtered.map((item, idx) => {
            const isHighlighted = idx === highlightIdx;
            return (
              <button
                key={item.name}
                type="button"
                onMouseDown={(e) => {
                  // Prevent input blur before selection registers
                  e.preventDefault();
                  selectLedger(item.name);
                }}
                onMouseEnter={() => setHighlightIdx(idx)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition ${
                  isHighlighted
                    ? "bg-surface-muted text-text-primary"
                    : "text-text-primary hover:bg-surface-muted/60"
                }`}
              >
                <span className="truncate font-medium">{item.name}</span>
                {item.parent && (
                  <span className="shrink-0 text-[10px] text-text-muted">
                    {item.parent}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
