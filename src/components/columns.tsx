import { useState } from "react";
import { createColumnHelper, type ColumnDef } from "@tanstack/react-table";
import { BadgeCheck, Download, FileText, PackageCheck, PackageOpen, Pencil, RotateCcw, Send, Trash2, Undo2, Archive } from "lucide-react";
import { COLLECTION_LABEL, STATUS_LABEL, type Vehicle } from "@/types/database";
import { ordinal } from "@/lib/visits";
import type { ExportFormat } from "@/lib/export";

export type TabKey = "draft" | "pending" | "passed" | "collection" | "daily";

interface Options {
  canEdit: (v: Vehicle) => boolean;
  canDelete: (v: Vehicle) => boolean;
  busyId: number | null;
  /** Whether the signed-in user may approve / unverify (inspector, admin) */
  canVerify: boolean;
  /** Whether the signed-in user may request verification for this draft */
  canSend: (v: Vehicle) => boolean;
  onSend: (v: Vehicle) => void;
  onApprove: (v: Vehicle) => void;
  onUnverify: (v: Vehicle) => void;
  onSendBack: (v: Vehicle) => void;
  onEdit: (v: Vehicle) => void;
  onDelete: (v: Vehicle) => void;
  onExport: (v: Vehicle, format: ExportFormat) => void;
  /** Save the Collection Person typed into a cell (blank clears it) */
  onSetPerson: (v: Vehicle, name: string) => Promise<void>;
  personSuggestions: string[];
}

interface CollectionOptions {
  onSetPerson: (v: Vehicle, name: string) => Promise<void>;
  personSuggestions: string[];
  busyId: number | null;
  /** inspector / admin: may undo collection steps */
  canUndo: boolean;
  onPlace: (v: Vehicle) => void;
  onCollect: (v: Vehicle) => void;
  onReturn: (v: Vehicle) => void;
  onReset: (v: Vehicle) => void;
}

const h = createColumnHelper<Vehicle>();

const fmtDate = (iso: string | null) =>
  iso
    ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

const STATUS_STYLE: Record<Vehicle["status"], string> = {
  draft: "bg-slate-100 text-slate-700",
  pending: "bg-amber-100 text-amber-800",
  passed: "bg-emerald-100 text-emerald-800",
};

function StatusBadge({ v }: { v: Vehicle }) {
  return (
    <span className={`badge ${STATUS_STYLE[v.status]}`}>
      {STATUS_LABEL[v.status]}
    </span>
  );
}

/** Click-to-edit Collection Person: optional free text with history suggestions, saved on Enter / blur. */
function PersonCell({ v, o }: { v: Vehicle; o: Pick<Options, "onSetPerson" | "personSuggestions"> }) {
  const [val, setVal] = useState<string | null>(null); // null = not editing
  const [busy, setBusy] = useState(false);
  const listId = "dl-collection-person";
  async function commit() {
    if (val === null) return;
    const next = val.trim();
    setVal(null);
    if (next === (v.collected_by_name ?? "")) return;
    setBusy(true);
    try {
      await o.onSetPerson(v, next);
    } finally {
      setBusy(false);
    }
  }
  if (val === null) {
    return (
      <button
        type="button"
        title="Click to edit Collection Person"
        disabled={busy}
        onClick={() => setVal(v.collected_by_name ?? "")}
        className="min-w-[7rem] rounded px-1.5 py-0.5 text-left hover:bg-slate-100 focus-visible:bg-slate-100"
      >
        {v.collected_by_name || <span className="text-slate-300">— add —</span>}
      </button>
    );
  }
  return (
    <>
      <input
        autoFocus
        list={listId}
        value={val}
        maxLength={80}
        onChange={(e) => setVal(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void commit();
          if (e.key === "Escape") setVal(null);
        }}
        placeholder="Who collected it?"
        className="w-40 rounded border border-indigo-400 bg-white px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-indigo-100"
      />
      <datalist id={listId}>
        {o.personSuggestions.slice(0, 60).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </>
  );
}

function VisitBadge({ n }: { n: number }) {
  return (
    <span
      title={`Visit #${n} of this vehicle`}
      className={`badge ${n > 1 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}
    >
      #{n} · {ordinal(n)} time
    </span>
  );
}

const BOX_STYLE: Record<Vehicle["collection_status"], string> = {
  empty: "bg-slate-100 text-slate-700",
  in_box: "bg-sky-100 text-sky-800",
  collected: "bg-emerald-100 text-emerald-800",
};

const BOX_SHORT: Record<Vehicle["collection_status"], string> = {
  empty: "Not in box",
  in_box: "In box",
  collected: "Collected",
};

const fmtStamp = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        timeZone: "Asia/Karachi",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

const dash = (v: string | null) => v || <span className="text-slate-300">—</span>;

const iconBtn =
  "rounded-md p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-30";

/**
 * The single "Collection" field: who collected the document / certificate (editable),
 * plus the box state and out-date as small read-only context once a record is verified.
 */
function CollectionCell({ v, o }: { v: Vehicle; o: Pick<Options, "onSetPerson" | "personSuggestions"> }) {
  const showState = v.status === "passed";
  return (
    <div className="flex min-w-[10rem] flex-col items-start gap-0.5 py-0.5">
      <PersonCell v={v} o={o} />
      {showState && (
        <span className="flex flex-wrap items-center gap-1.5 pl-1.5">
          <span className={`badge ${BOX_STYLE[v.collection_status]}`}>{BOX_SHORT[v.collection_status]}</span>
          {v.collected_at && <span className="text-[11px] text-slate-500">Out {fmtStamp(v.collected_at)}</span>}
        </span>
      )}
    </div>
  );
}

export function buildColumns(tab: TabKey, o: Options): ColumnDef<Vehicle, any>[] {
  // Order: record details -> Collection (middle) -> Status / certificate -> Verification (last)
  const cols: ColumnDef<Vehicle, any>[] = [
    h.accessor("id", {
      header: "S.No",
      cell: (c) => <span className="tabular-nums text-slate-500">{c.getValue()}</span>,
    }),
    h.accessor("jumper_no", {
      header: "Vehicle No",
      cell: (c) => <span className="font-semibold text-slate-900">{c.getValue()}</span>,
    }),
    h.accessor("visit_no", {
      header: "Visit",
      cell: (c) => <VisitBadge n={c.getValue() ?? 1} />,
    }),
    h.accessor("document_status", {
      header: "Documents Original Submitted",
      cell: (c) =>
        c.getValue() ? (
          <span className="block max-w-[260px] whitespace-normal leading-snug">{c.getValue()}</span>
        ) : (
          <span className="text-slate-300">—</span>
        ),
    }),
    h.accessor("date_of_entry", { header: "Date of Entry", cell: (c) => fmtDate(c.getValue()) }),
    h.accessor("district", { header: "District", cell: (c) => dash(c.getValue()) }),
    h.accessor("traffic_station", { header: "Traffic Station", cell: (c) => dash(c.getValue()) }),
    // ---- the single, unified Collection column (middle of the table) ----
    h.accessor("collected_by_name", {
      id: "collection",
      header: "Collection",
      cell: (c) => <CollectionCell v={c.row.original} o={o} />,
    }),
    h.accessor("status", {
      header: "Status",
      cell: (c) => <StatusBadge v={c.row.original} />,
    }),
  ];

  if (tab === "passed" || tab === "daily") {
    cols.push(
      h.accessor("certificate_no", {
        header: "Certificate No",
        cell: (c) => <span className="font-mono text-xs text-indigo-700">{c.getValue() ?? "—"}</span>,
      }),
      h.accessor("verified_by_name", { header: "Verified By", cell: (c) => dash(c.getValue()) }),
      h.accessor("verified_at", { header: "Verified On", cell: (c) => fmtDate(c.getValue()) })
    );
  }

  cols.push(
    h.display({
      id: "download",
      header: "Download",
      enableSorting: false,
      cell: (c) => {
        const v = c.row.original;
        const btn =
          "rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 active:bg-indigo-100";
        return (
          <div className="flex items-center gap-1">
            <Download className="h-3.5 w-3.5 text-slate-300" />
            <button className={btn} onClick={() => o.onExport(v, "pdf")} title="PDF">
              PDF
            </button>
            <button className={btn} onClick={() => o.onExport(v, "xlsx")} title="Excel">
              XLSX
            </button>
            <button className={btn} onClick={() => o.onExport(v, "docx")} title="Word">
              DOCX
            </button>
          </div>
        );
      },
    }),
    h.display({
      id: "actions",
      header: "Edit",
      enableSorting: false,
      cell: (c) => {
        const v = c.row.original;
        const editable = o.canEdit(v);
        const deletable = o.canDelete(v);
        return (
          <div className="flex items-center gap-0.5">
            {editable && (
              <button className={iconBtn} title="Edit" aria-label="Edit" onClick={() => o.onEdit(v)}>
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {deletable && (
              <button
                className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                title="Delete"
                aria-label="Delete"
                onClick={() => o.onDelete(v)}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      },
    }),
    // ---- Verification: always the very last column ----
    h.display({
      id: "verification",
      header: "Verification",
      enableSorting: false,
      cell: (c) => {
        const v = c.row.original;
        const busy = o.busyId === v.id;
        return (
          <div className="flex items-center gap-1.5">
            {v.status === "draft" && o.canSend(v) && (
              <button
                onClick={() => o.onSend(v)}
                disabled={busy}
                aria-busy={busy}
                title="Request verification: confirm the Collection, then move this entry to Pending for the inspector"
                className="btn btn-sm btn-primary"
              >
                <Send className="h-3.5 w-3.5" />
                Request Verification
              </button>
            )}
            {v.status === "pending" && o.canVerify && (
              <button
                onClick={() => o.onApprove(v)}
                disabled={busy}
                aria-busy={busy}
                title="Approve this record"
                className="btn btn-sm btn-primary"
              >
                <BadgeCheck className="h-3.5 w-3.5" />
                Approve
              </button>
            )}
            {v.status === "pending" && o.canVerify && (
              <button
                onClick={() => o.onSendBack(v)}
                disabled={busy}
                title="Undo request: send this record back to Working so it can be edited"
                className="btn btn-sm btn-pending"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Back to Working
              </button>
            )}
            {v.status === "pending" && !o.canVerify && (
              <span className="text-xs text-slate-500">Awaiting inspector</span>
            )}
            {v.status === "passed" && (
              <a
                href={`/certificate/${v.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm btn-secondary"
              >
                <FileText className="h-3.5 w-3.5" />
                Certificate
              </a>
            )}
            {v.status === "passed" && o.canVerify && (
              <button className={iconBtn} title="Undo approval (return to Pending)" aria-label="Undo approval" onClick={() => o.onUnverify(v)}>
                <Undo2 className="h-4 w-4" />
              </button>
            )}
          </div>
        );
      },
    })
  );

  return cols;
}

/** Collection Box table: verified records with their box state and hand-over details. */
export function buildCollectionColumns(o: CollectionOptions): ColumnDef<Vehicle, any>[] {
  return [
    h.accessor("id", { header: "S.No", cell: (c) => <span className="tabular-nums text-slate-500">{c.getValue()}</span> }),
    h.accessor("jumper_no", {
      header: "Vehicle No",
      cell: (c) => <span className="font-semibold text-slate-900">{c.getValue()}</span>,
    }),
    h.accessor("visit_no", { header: "Visit", cell: (c) => <VisitBadge n={c.getValue() ?? 1} /> }),
    h.accessor("date_of_entry", { header: "Entry Date", cell: (c) => fmtDate(c.getValue()) }),
    h.accessor("certificate_no", {
      header: "Certificate No",
      cell: (c) => <span className="font-mono text-xs text-indigo-700">{c.getValue() ?? "—"}</span>,
    }),
    // One unified Collection column: state + person + in/out stamps
    h.accessor("collected_by_name", {
      id: "collection",
      header: "Collection",
      cell: (c) => {
        const v = c.row.original;
        return (
          <div className="flex min-w-[13rem] flex-col items-start gap-0.5 py-0.5">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className={`badge ${BOX_STYLE[v.collection_status]}`}>{COLLECTION_LABEL[v.collection_status]}</span>
            </span>
            <PersonCell v={v} o={o} />
            <span className="pl-1.5 text-[11px] leading-snug text-slate-500">
              {v.box_placed_at && <>In box {fmtStamp(v.box_placed_at)}</>}
              {v.collected_at && <>{v.box_placed_at ? " · " : ""}Out {fmtStamp(v.collected_at)}</>}
              {v.collection_recorded_by_name && <> · by {v.collection_recorded_by_name}</>}
            </span>
          </div>
        );
      },
    }),
    h.display({
      id: "collection-actions",
      header: "Actions",
      enableSorting: false,
      cell: (c) => {
        const v = c.row.original;
        const busy = o.busyId === v.id;
        const btn = "btn btn-sm";
        return (
          <div className="flex items-center gap-1">
            {v.collection_status === "empty" && (
              <button disabled={busy} aria-busy={busy} onClick={() => o.onPlace(v)} className={`${btn} btn-primary`}>
                <Archive className="h-3.5 w-3.5" />
                Place in Box
              </button>
            )}
            {v.collection_status !== "collected" && (
              <button
                disabled={busy}
                aria-busy={busy}
                onClick={() => o.onCollect(v)}
                className={`${btn} btn-primary`}
              >
                <PackageCheck className="h-3.5 w-3.5" />
                Collect (Out)
              </button>
            )}
            {o.canUndo && v.collection_status === "collected" && (
              <button disabled={busy} onClick={() => o.onReturn(v)} className={`${btn} btn-secondary`}>
                <RotateCcw className="h-3.5 w-3.5" />
                Return to Box
              </button>
            )}
            {o.canUndo && v.collection_status !== "empty" && (
              <button
                disabled={busy}
                onClick={() => o.onReset(v)}
                title="Reset to Empty Box"
                className={iconBtn}
              >
                <PackageOpen className="h-4 w-4" />
              </button>
            )}
            <a
              href={`/certificate/${v.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm btn-secondary"
            >
              <FileText className="h-3.5 w-3.5" />
              Certificate
            </a>
          </div>
        );
      },
    }),
  ];
}
