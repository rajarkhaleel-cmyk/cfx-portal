"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface Props {
  /** Renders the trigger; spread `props` on the button */
  trigger: (api: {
    open: boolean;
    toggle: () => void;
    props: { ref: React.RefObject<HTMLButtonElement | null>; "aria-haspopup": "menu"; "aria-expanded": boolean };
  }) => React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  /** Where the panel opens relative to the trigger */
  align?: "start" | "end";
  /** Open upwards (for menus at the bottom of the screen) */
  up?: boolean;
  /** Same width as the trigger */
  matchWidth?: boolean;
  className?: string;
}

/**
 * Menu / popover rendered in a portal with fixed positioning, so it is never clipped by scrolling
 * tables or sidebars. Closes on outside click, Escape, scroll and resize.
 */
export default function Popover({ trigger, children, align = "start", up = false, matchWidth = false, className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const vh = window.innerHeight;
    setPos({
      left: align === "end" ? r.right : r.left,
      top: up ? r.top - 6 : r.bottom + 6,
      width: r.width,
      maxH: up ? r.top - 16 : vh - r.bottom - 16,
    });
  }, [open, align, up]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || btn.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), btn.current?.focus());
    const onMove = (e: Event) => {
      if (panel.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open]);

  return (
    <>
      {trigger({
        open,
        toggle: () => setOpen((o) => !o),
        props: { ref: btn, "aria-haspopup": "menu", "aria-expanded": open },
      })}
      {open &&
        pos &&
        createPortal(
          <div
            ref={panel}
            role="menu"
            style={{
              position: "fixed",
              left: align === "end" ? undefined : pos.left,
              right: align === "end" ? window.innerWidth - pos.left : undefined,
              top: up ? undefined : pos.top,
              bottom: up ? window.innerHeight - pos.top : undefined,
              minWidth: matchWidth ? pos.width : undefined,
              maxHeight: Math.max(160, pos.maxH),
              boxShadow: "var(--shadow-pop)",
            }}
            className={`z-[70] overflow-auto rounded-lg border border-slate-200 bg-white p-1 ${className}`}
          >
            {children(close)}
          </div>,
          document.body
        )}
    </>
  );
}

/** A row inside a Popover */
export function MenuItem({
  children,
  onClick,
  danger,
  disabled,
  href,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  href?: string;
}) {
  const cls = `flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-40 ${
    danger ? "text-rose-600 hover:bg-rose-50" : "text-slate-700 hover:bg-slate-100"
  }`;
  if (href) {
    return (
      <a role="menuitem" href={href} className={cls} onClick={onClick}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick} className={cls}>
      {children}
    </button>
  );
}
