"use client";

import ThemeSwitcher from "./ThemeSwitcher";
import { useCallback, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import UserManager from "./UserManager";

export default function TeamPanel({ name }: { name: string }) {
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const flash = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4500);
  }, []);

  return (
    <div className="min-h-screen bg-[var(--cfx-bg)]">
      <header className="flex flex-wrap items-center justify-between gap-3 side-surface side-border border-b px-4 py-4 sm:px-8">
        <div>
          <p className="text-xs uppercase tracking-widest side-muted">Inspector</p>
          <h1 className="text-xl font-semibold">My Team</h1>
          <p className="text-xs side-muted">Assistants / data-entry users managed by {name}</p>
        </div>
        <div className="flex items-center gap-2">
        <ThemeSwitcher onSide />
        <Link href="/" className="inline-flex items-center gap-2 side-chip px-3.5 py-2 text-sm font-medium">
          <ArrowLeft className="h-4 w-4" /> CFX
        </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-8">
        <UserManager viewerRole="inspector" flash={flash} />
      </main>
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className={`fixed bottom-4 right-4 z-[60] max-w-sm rounded-md px-4 py-2.5 text-sm font-medium text-white shadow-lg ${
              toast.kind === "ok" ? "bg-emerald-600" : "bg-rose-600"
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
