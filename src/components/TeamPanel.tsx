"use client";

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
      <header className="flex flex-wrap items-center justify-between gap-3 bg-[var(--cfx-side)] px-4 py-4 text-white sm:px-8">
        <div>
          <p className="text-xs uppercase tracking-widest text-emerald-100/60">Inspector</p>
          <h1 className="text-xl font-semibold">My Team</h1>
          <p className="text-xs text-emerald-100/60">Assistants / data-entry users managed by {name}</p>
        </div>
        <Link href="/" className="inline-flex items-center gap-2 rounded-md bg-white/10 px-3.5 py-2 text-sm font-medium hover:bg-white/20 active:bg-white/25">
          <ArrowLeft className="h-4 w-4" /> CFX
        </Link>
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
