"use client";

import { useRouter } from "next/navigation";
import BatchEntryModal from "../BatchEntryModal";
import { usePortal } from "./PortalProvider";

/** Separate "Add New Entry" page (no modal over the tables). */
export default function NewEntryPage() {
  const router = useRouter();
  const p = usePortal();
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <BatchEntryModal
        page
        defaultName=""
        suggest={p.suggest}
        visitCounts={p.vCounts}
        onSave={p.addBatch}
        onClose={() => router.back()}
      />
    </div>
  );
}
