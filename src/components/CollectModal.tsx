"use client";

import { useState } from "react";
import { Loader2, PackageCheck } from "lucide-react";
import Modal from "./Modal";
import SuggestInput from "./SuggestInput";

interface Props {
  /** Vehicle Nos being handed over */
  plates: string[];
  /** Past collectors, most-used first */
  suggestions: string[];
  onSubmit: (collector: string) => Promise<void>;
  onClose: () => void;
}

/** Records who collected the document / certificate and takes it out of the collection box. */
export default function CollectModal({ plates, suggestions, onSubmit, onClose }: Props) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter the name of the person who collected the document.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record the collection.");
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Collect (Out of Box)"
      subtitle={`${plates.length} record${plates.length === 1 ? "" : "s"}: the date and time are recorded automatically.`}
      onClose={onClose}
    >
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
          {plates.slice(0, 8).join(", ")}
          {plates.length > 8 ? ` and ${plates.length - 8} more` : ""}
        </p>
        <SuggestInput
          label="Collection Person (who collected it)"
          value={name}
          onChange={setName}
          suggestions={suggestions}
          placeholder="Name of the person"
          maxLength={80}
          required
          autoFocus
        />
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />}
            Confirm collected
          </button>
        </div>
      </form>
    </Modal>
  );
}
