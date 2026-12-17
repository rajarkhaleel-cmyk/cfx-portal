"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, FileX } from "lucide-react";
import EntryModal from "../EntryModal";
import { canEdit } from "@/types/database";
import { usePortal } from "./PortalProvider";

/** Detail / edit page for one record, opened from a table row. */
export default function RecordPage({ id }: { id: number }) {
  const router = useRouter();
  const edit = useSearchParams().get("edit") === "1";
  const p = usePortal();
  const v = p.vehicles.find((x) => x.id === id);
  const mayEdit = !!v && canEdit(v, p.profile.id, p.profile.role);
  const ro = !edit || !mayEdit;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <button type="button" onClick={() => router.back()} className="btn btn-secondary mb-3">
        <ArrowLeft className="h-4 w-4" /> Back
      </button>
      {v && ro && mayEdit && (
        <button type="button" onClick={() => router.replace(`/records/${v.id}?edit=1`)} className="btn btn-primary mb-3 ml-2">
          Edit record
        </button>
      )}
      {!v ? (
        <div className="grid place-items-center rounded-lg border border-slate-200 bg-white py-16 text-slate-500">
          <FileX className="mb-2 h-8 w-8" />
          <p className="text-sm">This record was not found. It may have been deleted.</p>
        </div>
      ) : (
        <fieldset disabled={ro} className="min-w-0">
        <EntryModal
          page
          key={`${v.id}-${v.status}-${v.collected_by_name ?? ""}`}
          mode="edit"
          initial={v}
          defaultName=""
          suggest={p.suggest}
          onSubmit={(input) => p.saveEdit(v.id, input)}
          onClose={() => router.back()}
        />
        </fieldset>
      )}
    </div>
  );
}
