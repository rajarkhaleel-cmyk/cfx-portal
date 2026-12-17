"use client";

import { useEffect, useState } from "react";
import { Leaf, Moon, Sun } from "lucide-react";

export type ThemeKey = "default" | "light" | "dark";

const KEY = "cfx-theme";

const THEMES: { key: ThemeKey; label: string; Icon: typeof Sun }[] = [
  { key: "default", label: "Default", Icon: Leaf },
  { key: "light", label: "Light", Icon: Sun },
  { key: "dark", label: "Dark", Icon: Moon },
];

function current(): ThemeKey {
  const t = typeof document !== "undefined" ? document.documentElement.dataset.theme : undefined;
  return t === "light" || t === "dark" ? t : "default";
}

function apply(t: ThemeKey) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: the choice just lasts for this visit */
  }
}

interface Props {
  /** "compact": icons only (top bar). "labelled": icon + text (menus). */
  variant?: "compact" | "labelled";
  /** Colour the control for dark sidebar / header surfaces */
  onSide?: boolean;
  className?: string;
}

/**
 * Default / Light / Dark switch, available to every role on every page.
 * The choice is stored in localStorage and applied as <html data-theme>; an inline script in the
 * root layout applies it before first paint.
 */
export default function ThemeSwitcher({ variant = "compact", onSide = false, className = "" }: Props) {
  const [theme, setTheme] = useState<ThemeKey>("default");

  useEffect(() => {
    setTheme(current());
    // keep several open tabs in step
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && (e.newValue === "light" || e.newValue === "dark" || e.newValue === "default")) {
        document.documentElement.dataset.theme = e.newValue;
        setTheme(e.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const frame = onSide ? "side-border border" : "border-slate-200 border";
  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className={`inline-flex items-center gap-0.5 rounded-md ${frame} p-0.5 ${className}`}
    >
      {THEMES.map(({ key, label, Icon }) => {
        const on = theme === key;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            onClick={() => {
              apply(key);
              setTheme(key);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded px-2 py-1 text-xs font-medium ${
              on
                ? "bg-indigo-600 text-white"
                : onSide
                  ? "side-muted hover:bg-white/10 active:bg-white/20"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 active:bg-slate-200"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {variant === "labelled" && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
