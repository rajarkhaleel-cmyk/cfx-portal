"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import Modal from "./Modal";
import SuggestInput from "./SuggestInput";

interface Props {
  /** Vehicle No being sent for verification */
  plate: string;
  /** Collection value already on the record (blank when nothing is filled yet) */
  initial: string;
  /** Past collection values, most-used first */
  suggestions: string[];
  /** Save the Collection (when given) then request verification. Blank = request without Collection. */
  onSubmit: (collection: string) => Promise<void>;
  onClose: () => void;
}

/**
 * Request Verification step 1: fill the single Collection field, then continue to Verification.
 * Collection stays optional (as before), so "Request without Collection" is always available.
 */
export default function RequestCollectionModal({ plate, initial, suggestions, onSubmit, onClose }: Props) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState<"save" | "skip" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "save" | "skip", collection: string) {
    setBusy(kind);
    setError(null);
    try {
      await onSubmit(collection);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request verification.");
      setBusy(null);
    }
  }

  return (
    <Modal
      title="Collection, then Verification"
      subtitle={`${plate}: fill the Collection, then request verification.`}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run("save", value.trim());
        }}
        className="space-y-4"
      >
        <SuggestInput
          label="Collection"
          value={value}
          onChange={setValue}
          suggestions={suggestions}
          placeholder="Who collects the document / certificate"
          maxLength={80}
          autoFocus
        />
        {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={busy !== null}
            aria-busy={busy === "skip"}
            onClick={() => void run("skip", "")}
            className="btn btn-secondary"
            title="Request verification and leave Collection blank (it can be filled later)"
          >
            Request without Collection
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={busy !== null} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={busy !== null || value.trim() === ""} aria-busy={busy === "save"} className="btn btn-primary">
              <Send className="h-3.5 w-3.5" />
              Save &amp; Request Verification
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
