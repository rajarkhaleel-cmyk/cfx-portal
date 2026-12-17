"use client";

import { useMemo, useRef, useState } from "react";
import { CalendarDays, Loader2, Plus, ArrowDownToLine, X } from "lucide-react";
import Modal from "./Modal";
import { parseDate, parsePasted, validateDrafts, type EntryDraft } from "@/lib/import/parse";
import type { ImportResult, ImportRow } from "@/lib/vehicle-actions";
import type { SuggestField } from "@/lib/suggestions";
import { nextVisits, ordinal } from "@/lib/visits";

const START_ROWS = 10;
const MAX_ROWS = 50;

interface Props {
  defaultName: string;
  suggest: Record<SuggestField, string[]>;
  /** Highest visit number already recorded per (upper-cased) Vehicle No */
  visitCounts: Map<string, number>;
  /** Inserts the whole batch in one go. */
  onSave: (rows: ImportRow[]) => Promise<ImportResult>;
  onClose: () => void;
  /** Render as a full page instead of a dialog */
  page?: boolean;
}

interface Row {
  key: number;
  jumper_no: string;
  document_status: string;
  date_of_entry: string;
  district: string;
  traffic_station: string;
  name: string;
}

type Shared = "date_of_entry" | "district" | "traffic_station" | "name";

// Grid columns in tab order (used by keyboard + paste handling).
const COLS = ["jumper_no", "document_status", "date_of_entry", "district", "traffic_station", "name"] as const;
type Col = (typeof COLS)[number];

const todayIso = () => {
  const d = new Date();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
};

const input =
  "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

export default function BatchEntryModal({ defaultName, suggest, visitCounts, onSave, onClose, page }: Props) {
  const keySeq = useRef(0);
  const blank = (): Row => ({
    key: keySeq.current++,
    jumper_no: "",
    document_status: "",
    date_of_entry: todayIso(),
    district: "",
    traffic_station: "",
    name: "",
  });

  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: START_ROWS }, blank));
  const [shared, setShared] = useState<Record<Shared, string>>({
    date_of_entry: todayIso(),
    district: "",
    traffic_station: "",
    name: "",
  });
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filledCount = useMemo(
    () => rows.filter((r) => r.jumper_no.trim() || r.document_status.trim()).length,
    [rows]
  );

  const visits = useMemo(() => nextVisits(rows.map((r) => r.jumper_no), visitCounts), [rows, visitCounts]);
  const repeatCount = visits.filter((n) => n > 1).length;

  const setCell = (key: number, col: Col, value: string) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [col]: col === "jumper_no" ? value.toUpperCase() : value } : r)));
    setErrors((e) => {
      if (!(key in e)) return e;
      const { [key]: _drop, ...rest } = e;
      void _drop;
      return rest;
    });
  };

  const applyAll = (field: Shared, value: string = shared[field]) =>
    setRows((prev) => prev.map((r) => ({ ...r, [field]: value })));

  /** Copy the first row's value down every row below it. */
  const fillDown = (col: Col) =>
    setRows((prev) => (prev.length < 2 ? prev : prev.map((r, i) => (i === 0 ? r : { ...r, [col]: prev[0][col] }))));

  const addRows = () =>
    setRows((prev) => {
      const room = MAX_ROWS - prev.length;
      if (room <= 0) return prev;
      return [...prev, ...Array.from({ length: Math.min(5, room) }, blank)];
    });

  const clearRow = (key: number) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...blank(), key: r.key, name: r.name, date_of_entry: r.date_of_entry, district: r.district, traffic_station: r.traffic_station } : r)));

  // Excel-style paste: tab/newline separated text fills the grid from the focused cell.
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
    const text = e.clipboardData.getData("text");
    if (!/[\t\n]/.test(text.trim())) return; // plain single value: normal paste
    e.preventDefault();
    const grid = parsePasted(text);
    setRows((prev) => {
      const next = [...prev];
      while (next.length < Math.min(MAX_ROWS, rowIdx + grid.length)) next.push(blank());
      grid.forEach((cells, i) => {
        const target = next[rowIdx + i];
        if (!target) return;
        const upd: Row = { ...target };
        cells.forEach((v, j) => {
          const col = COLS[colIdx + j];
          if (!col) return;
          if (col === "date_of_entry") upd.date_of_entry = parseDate(v) ?? v;
          else if (col === "jumper_no") upd.jumper_no = v.toUpperCase();
          else upd[col] = v;
        });
        next[rowIdx + i] = upd;
      });
      return next;
    });
    setErrors({});
  };

  // Enter moves down the same column (like a spreadsheet).
  const onEnter = (e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const el = document.querySelector<HTMLInputElement>(`[data-cell="${rowIdx + 1}-${colIdx}"]`);
    el?.focus();
  };

  async function save() {
    setMessage(null);
    const filled = rows
      .map((r, i) => ({ r, line: i + 1 }))
      .filter(({ r }) => r.jumper_no.trim() || r.document_status.trim());
    if (filled.length === 0) {
      setMessage("Enter at least one vehicle (type a Vehicle No in any row).");
      return;
    }
    const drafts: EntryDraft[] = filled.map(({ r, line }) => ({
      line,
      jumper_no: r.jumper_no,
      document_status: r.document_status,
      date_of_entry: r.date_of_entry,
      district: r.district,
      traffic_station: r.traffic_station,
      name: r.name,
    }));
    const checks = validateDrafts(drafts);
    const bad = checks.filter((c) => c.error);
    if (bad.length > 0) {
      const map: Record<number, string> = {};
      for (const c of bad) map[rows[c.line - 1].key] = c.error as string;
      setErrors(map);
      setMessage(`${bad.length} row${bad.length === 1 ? " needs" : "s need"} fixing before saving (highlighted below).`);
      return;
    }
    setBusy(true);
    try {
      const res = await onSave(checks.map((c) => ({ ...(c.row as NonNullable<typeof c.row>) })));
      if (res.failed.length === 0) {
        onClose();
        return;
      }
      // Some rows were rejected by the database: keep only those, show why.
      const failedLines = new Map<number, string>(res.failed.map((f) => [f.line, f.message] as [number, string]));
      const keep: Row[] = [];
      const map: Record<number, string> = {};
      rows.forEach((r, i) => {
        const msg = failedLines.get(i + 1);
        if (msg) {
          keep.push(r);
          map[r.key] = msg;
        }
      });
      while (keep.length < START_ROWS) keep.push(blank());
      setRows(keep);
      setErrors(map);
      setMessage(`${res.inserted.length} saved. ${res.failed.length} could not be saved - see the highlighted rows.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save the entries.");
    } finally {
      setBusy(false);
    }
  }

  const list = (id: string, items: string[]) => (
    <datalist id={id}>
      {items.slice(0, 60).map((s) => (
        <option key={s} value={s} />
      ))}
    </datalist>
  );

  const FillBtn = ({ col }: { col: Col }) => (
    <button
      type="button"
      title="Copy row 1's value down to every row"
      onClick={() => fillDown(col)}
      className="ml-1 inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-white px-1 py-0.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50"
    >
      <ArrowDownToLine className="h-3 w-3" />
      Fill
    </button>
  );

  const sharedField = (field: Shared, label: string, placeholder: string, listId?: string, chips?: string[]) => (
    <div className="min-w-[10rem] flex-1">
      <label className="mb-1 block text-xs font-medium text-slate-600">{label}</label>
      <div className="flex gap-1.5">
        <input
          type={field === "date_of_entry" ? "date" : "text"}
          max={field === "date_of_entry" ? todayIso() : undefined}
          list={listId}
          value={shared[field]}
          placeholder={placeholder}
          maxLength={80}
          onChange={(e) => setShared((s) => ({ ...s, [field]: e.target.value }))}
          className={input}
        />
        <button
          type="button"
          onClick={() => applyAll(field)}
          className="shrink-0 rounded-lg bg-indigo-600 px-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          Apply to all
        </button>
      </div>
      {chips && chips.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {chips.slice(0, 5).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                setShared((s) => ({ ...s, [field]: c }));
                applyAll(field, c);
              }}
              className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <Modal
      title="New Entry"
      subtitle="Fill up to 10 vehicles, then save them all at once. Empty rows are ignored."
      onClose={onClose}
      page={page}
      full
    >
      {list("dl-docs", suggest.document_status)}
      {list("dl-district", suggest.district)}
      {list("dl-station", suggest.traffic_station)}
      {list("dl-name", suggest.collected_by_or_operator_name)}

      <div className="space-y-4">
        {/* shared fields */}
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Same for every vehicle? Type once, apply to all rows
          </p>
          <div className="flex flex-wrap gap-3">
            {sharedField("district", "District", "e.g. Korangi", "dl-district", suggest.district)}
            {sharedField("traffic_station", "Traffic Station", "e.g. Korangi Traffic Section", "dl-station")}
            {sharedField("name", "Collection Person (optional)", "Collection person", "dl-name")}
            {sharedField("date_of_entry", "Date of Entry", "")}
          </div>
        </div>

        {/* grid */}
        <div className="max-h-[48vh] overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[62rem] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs font-semibold text-slate-600">
              <tr>
                <th className="w-9 px-2 py-2 text-center">#</th>
                <th className="px-2 py-2">Vehicle No *</th>
                <th className="w-20 px-2 py-2">Visit</th>
                <th className="px-2 py-2">
                  Documents Original Submitted
                  <FillBtn col="document_status" />
                </th>
                <th className="w-36 px-2 py-2">
                  Date of Entry
                  <FillBtn col="date_of_entry" />
                </th>
                <th className="px-2 py-2">
                  District
                  <FillBtn col="district" />
                </th>
                <th className="px-2 py-2">
                  Traffic Station
                  <FillBtn col="traffic_station" />
                </th>
                <th className="px-2 py-2">
                  Collection Person
                  <FillBtn col="name" />
                </th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const err = errors[r.key];
                const cell = (col: Col, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
                  const ci = COLS.indexOf(col);
                  return (
                    <input
                      data-cell={`${i}-${ci}`}
                      value={r[col]}
                      onChange={(e) => setCell(r.key, col, e.target.value)}
                      onPaste={(e) => onPaste(e, i, ci)}
                      onKeyDown={(e) => onEnter(e, i, ci)}
                      autoComplete="off"
                      className={`${input} ${col === "jumper_no" ? "font-semibold uppercase" : ""}`}
                      {...props}
                    />
                  );
                };
                return (
                  <tr key={r.key} className={`border-t border-slate-100 align-top ${err ? "bg-rose-50" : ""}`}>
                    <td className="px-2 py-1.5 text-center text-xs text-slate-400">{i + 1}</td>
                    <td className="px-1.5 py-1.5">{cell("jumper_no", { placeholder: "e.g. LEA-1234", maxLength: 50 })}</td>
                    <td className="px-1.5 py-2">
                      {visits[i] > 0 && (
                        <span
                          className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            visits[i] > 1 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {ordinal(visits[i])} time
                        </span>
                      )}
                    </td>
                    <td className="px-1.5 py-1.5">
                      {cell("document_status", { list: "dl-docs", placeholder: "CNIC, Original Registration Book", maxLength: 300 })}
                    </td>
                    <td className="px-1.5 py-1.5">
                      {cell("date_of_entry", { type: "date", max: todayIso() })}
                    </td>
                    <td className="px-1.5 py-1.5">{cell("district", { list: "dl-district", maxLength: 80 })}</td>
                    <td className="px-1.5 py-1.5">{cell("traffic_station", { list: "dl-station", maxLength: 80 })}</td>
                    <td className="px-1.5 py-1.5">{cell("name", { list: "dl-name", maxLength: 80 })}</td>
                    <td className="px-1 py-1.5">
                      <button
                        type="button"
                        aria-label={`Clear row ${i + 1}`}
                        onClick={() => clearRow(r.key)}
                        className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      {err && <span className="sr-only">{err}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {repeatCount > 0 && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            {repeatCount} row{repeatCount === 1 ? " is" : "s are"} a repeat visit of a vehicle already on record. That is fine: each
            arrival is saved as its own entry and counted (2nd time, 3rd time, ...).
          </p>
        )}
        {Object.keys(errors).length > 0 && (
          <ul className="max-h-24 space-y-0.5 overflow-auto rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
            {rows.map((r, i) =>
              errors[r.key] ? (
                <li key={r.key}>
                  Row {i + 1}: {errors[r.key]}
                </li>
              ) : null
            )}
          </ul>
        )}
        {message && (
          <p className={`rounded-xl p-3 text-sm ${Object.keys(errors).length ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
            {message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <button
              type="button"
              onClick={addRows}
              disabled={rows.length >= MAX_ROWS}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Add More Rows
            </button>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4" />
              {filledCount} of {rows.length} rows filled
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || filledCount === 0}
              onClick={() => void save()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Save All Entries{filledCount > 0 ? ` (${filledCount})` : ""}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
