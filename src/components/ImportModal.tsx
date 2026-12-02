"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Trash2 } from "lucide-react";
import Modal from "./Modal";
import {
  parseDate,
  parsePasted,
  parseVehicleFile,
  validateDrafts,
  type EntryDraft,
} from "@/lib/import/parse";
import { downloadTemplateXlsx, downloadTemplateCsv } from "@/lib/import/template";
import type { ImportResult, ImportRow } from "@/lib/vehicle-actions";
import type { SuggestField } from "@/lib/suggestions";
import { nextVisits, ordinal } from "@/lib/visits";

interface Props {
  /** Signed-in user's name: default for the Name column */
  defaultName: string;
  suggest: Record<SuggestField, string[]>;
  /** Highest visit number already recorded per (upper-cased) Vehicle No */
  visitCounts: Map<string, number>;
  onImport: (rows: ImportRow[]) => Promise<ImportResult>;
  onClose: () => void;
}

interface Preview {
  fileName: string;
  rows: EntryDraft[];
  ignored: number;
  /** Why Name was filled automatically (missing column / blank cells), if it was */
  nameNote: string | null;
}

const COLS = ["jumper_no", "document_status", "date_of_entry", "district", "traffic_station", "name"] as const;
type Col = (typeof COLS)[number];
const PAGE = 200;

const cellInput =
  "w-full min-w-[5rem] rounded border border-transparent bg-transparent px-1.5 py-1 text-xs outline-none hover:border-slate-200 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100";

export default function ImportModal({ defaultName, suggest, visitCounts, onImport, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [nameAll, setNameAll] = useState(defaultName);
  const [shown, setShown] = useState(PAGE);
  const [result, setResult] = useState<{ inserted: number; failed: ImportResult["failed"] } | null>(
    null
  );

  const rows = preview?.rows ?? [];
  const checks = useMemo(() => validateDrafts(rows), [rows]);
  const visits = useMemo(() => nextVisits(rows.map((r) => r.jumper_no), visitCounts), [rows, visitCounts]);
  const repeatCount = visits.filter((n) => n > 1).length;
  const validCount = checks.filter((c) => !c.error).length;
  const invalidCount = checks.length - validCount;

  const setRows = (fn: (prev: EntryDraft[]) => EntryDraft[]) =>
    setPreview((p) => (p ? { ...p, rows: fn(p.rows) } : p));

  async function handleFile(file: File | undefined) {
    setError(null);
    setPreview(null);
    setResult(null);
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await parseVehicleFile(file);
      const fallback = defaultName.trim();
      const blanks = parsed.rows.filter((r) => !r.name.trim()).length;
      let nameNote: string | null = null;
      let drafts = parsed.rows;
      if (blanks > 0 && fallback) {
        drafts = parsed.rows.map((r) => (r.name.trim() ? r : { ...r, name: fallback }));
        nameNote = parsed.hasNameColumn
          ? `${blanks} row${blanks === 1 ? " had" : "s had"} no Name, so "${fallback}" was filled in. Change it below if the documents were received by someone else.`
          : `The file has no Name column, so "${fallback}" was filled in for all ${blanks} rows. Change it below if the documents were received by someone else.`;
      } else if (blanks > 0) {
        nameNote = parsed.hasNameColumn
          ? "Some rows have no Name. Enter the assistant's name below and apply it to all rows."
          : "The file has no Name column. Enter the assistant's name below and apply it to all rows.";
      }
      setNameAll(fallback);
      setShown(PAGE);
      setPreview({ fileName: file.name, rows: drafts, ignored: parsed.ignored, nameNote });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the file.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function handleImport() {
    const ready = checks.filter((c) => !c.error).map((c) => c.row as NonNullable<typeof c.row>);
    if (ready.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await onImport(ready);
      setResult({ inserted: res.inserted.length, failed: res.failed });
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  const setCell = (idx: number, col: Col, value: string) =>
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [col]: col === "jumper_no" ? value.toUpperCase() : value } : r)));

  const applyName = () => {
    const v = nameAll.trim();
    if (!v) return;
    setRows((prev) => prev.map((r) => ({ ...r, name: v })));
    setPreview((p) => (p ? { ...p, nameNote: null } : p));
  };

  const removeRow = (idx: number) => setRows((prev) => prev.filter((_, i) => i !== idx));

  // Paste a block copied from Excel / Sheets into any cell.
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
    const text = e.clipboardData.getData("text");
    if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    const grid = parsePasted(text);
    setRows((prev) => {
      const next = [...prev];
      let line = next.reduce((m, r) => Math.max(m, r.line), 0);
      while (next.length < rowIdx + grid.length) {
        line += 1;
        next.push({ line, jumper_no: "", document_status: "", date_of_entry: "", district: "", traffic_station: "", name: nameAll.trim() });
      }
      grid.forEach((cells, i) => {
        const upd: EntryDraft = { ...next[rowIdx + i] };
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
  };

  const hasNameIssue = rows.some((r) => !r.name.trim());

  return (
    <Modal title="Import vehicles from file" onClose={onClose} full>
      <datalist id="imp-dl-name">
        {suggest.collected_by_or_operator_name.slice(0, 60).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <div className="space-y-4 text-sm">
        {!result && !preview && (
          <p className="text-slate-600">
            Upload an Excel (<b>.xlsx</b>) or <b>.csv</b> file with a header row. Columns: <b>Vehicle No</b> (required;
            repeat plates are allowed and counted as 2nd, 3rd ... visits), <b>Documents Original Submitted</b>, <b>Date of Entry</b>, <b>District</b>,{" "}
            <b>Traffic Station</b> and <b>Name</b> (the assistant who received the documents; an optional{" "}
            <b>S.No</b> column is ignored). No Name column? No problem - you can set it once for all rows in the
            preview, edit any cell, or paste rows straight from Excel.
          </p>
        )}
        {!result && (
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={busy}
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="text-sm file:mr-3 file:rounded file:border-0 file:bg-indigo-600 file:px-4 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-indigo-700"
            />
            <button
              type="button"
              onClick={() => {
                downloadTemplateXlsx().catch(() => downloadTemplateCsv());
              }}
              className="font-medium text-indigo-600 hover:underline"
            >
              Download Import Template (.xlsx)
            </button>
            <button type="button" onClick={downloadTemplateCsv} className="text-xs text-gray-500 hover:underline">
              or .csv
            </button>
          </div>
        )}

        {busy && !result && <p className="text-gray-500">Working…</p>}
        {error && <p className="rounded bg-red-50 p-2 text-red-700">{error}</p>}

        {preview && (
          <div className="space-y-3">
            <div className="rounded bg-gray-50 p-3">
              <div className="font-medium">{preview.fileName}</div>
              <div className="mt-1">
                <span className="font-semibold text-green-700">{validCount} rows ready to import</span>
                {" · "}
                <span className={invalidCount ? "font-semibold text-red-700" : "text-gray-600"}>
                  {invalidCount} need fixing (will be skipped)
                </span>
                {" · "}
                {rows.length} filled row(s) in file
                {preview.ignored > 0 && (
                  <span className="text-gray-500"> · {preview.ignored} blank/sample row(s) ignored</span>
                )}
              </div>
            </div>

            {/* Name for all rows */}
            <div
              className={`rounded-xl border p-3 ${
                hasNameIssue ? "border-amber-300 bg-amber-50" : "border-indigo-100 bg-indigo-50/60"
              }`}
            >
              {preview.nameNote && <p className="mb-2 text-xs text-amber-800">{preview.nameNote}</p>}
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Assistant / Receiver Name (Apply to All Imported Rows)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  list="imp-dl-name"
                  value={nameAll}
                  onChange={(e) => setNameAll(e.target.value)}
                  maxLength={50}
                  placeholder="Assistant name"
                  className="min-w-[14rem] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
                <button
                  type="button"
                  onClick={applyName}
                  disabled={!nameAll.trim()}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Apply to all rows
                </button>
              </div>
            </div>

            {repeatCount > 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                {repeatCount} row{repeatCount === 1 ? " is" : "s are"} a repeat visit (the same Vehicle No is already on record or
                appears more than once here). Every arrival is imported as its own entry and counted: 2nd time, 3rd time, ...
              </p>
            )}
            <p className="text-xs text-slate-500">
              Click any cell to edit it, or paste rows copied from Excel. Rows in red are skipped until fixed.
            </p>

            <div className="max-h-[44vh] overflow-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[62rem] border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-100 text-left font-semibold text-slate-600">
                  <tr>
                    <th className="px-2 py-2">Row</th>
                    <th className="px-2 py-2">Vehicle No</th>
                    <th className="px-2 py-2">Visit</th>
                    <th className="px-2 py-2">Documents Original Submitted</th>
                    <th className="px-2 py-2">Date of Entry</th>
                    <th className="px-2 py-2">District</th>
                    <th className="px-2 py-2">Traffic Station</th>
                    <th className="px-2 py-2">
                      Name
                      <button
                        type="button"
                        onClick={applyName}
                        disabled={!nameAll.trim()}
                        title="Set every row's Name to the name entered above"
                        className="ml-1.5 inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                      >
                        <ArrowDownToLine className="h-3 w-3" />
                        Apply to all
                      </button>
                    </th>
                    <th className="px-2 py-2">Status</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, shown).map((r, i) => {
                    const c = checks[i];
                    return (
                      <tr key={r.line + "-" + i} className={`border-t border-slate-100 ${c?.error ? "bg-rose-50" : ""}`}>
                        <td className="px-2 py-1 text-slate-400">{r.line}</td>
                        {COLS.map((col, ci) => (
                          <Fragment key={col}>
                          <td className="px-1 py-0.5">
                            <input
                              value={r[col]}
                              list={col === "name" ? "imp-dl-name" : undefined}
                              onChange={(e) => setCell(i, col, e.target.value)}
                              onPaste={(e) => onPaste(e, i, ci)}
                              placeholder={col === "date_of_entry" ? "today" : ""}
                              className={`${cellInput} ${col === "jumper_no" ? "font-semibold" : ""}`}
                            />
                          </td>
                          {col === "jumper_no" && (
                            <td className="whitespace-nowrap px-2 py-1">
                              {visits[i] > 0 && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    visits[i] > 1 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {ordinal(visits[i])} time
                                </span>
                              )}
                            </td>
                          )}
                          </Fragment>
                        ))}
                        <td className={`whitespace-nowrap px-2 py-1 ${c?.error ? "text-rose-700" : "text-emerald-700"}`}>
                          {c?.error ?? "Ready"}
                        </td>
                        <td className="px-1">
                          <button
                            type="button"
                            aria-label={`Remove row ${r.line}`}
                            onClick={() => removeRow(i)}
                            className="rounded p-1 text-slate-300 hover:bg-slate-100 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {rows.length > shown && (
                <div className="p-2 text-center">
                  <button
                    type="button"
                    onClick={() => setShown((n) => n + PAGE)}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Showing {shown} of {rows.length} rows - show more
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {result && (
          <div className="space-y-2">
            <p className="rounded bg-green-50 p-3 font-medium text-green-800">
              {result.inserted} entr{result.inserted === 1 ? "y" : "ies"} imported successfully!
            </p>
            {result.failed.length > 0 && (
              <div className="rounded border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                <div className="font-medium">{result.failed.length} row(s) could not be imported:</div>
                <ul className="mt-1 max-h-32 overflow-auto">
                  {result.failed.map((f, i) => (
                    <li key={i}>
                      Row {f.line}: {f.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-gray-300 px-4 py-2 hover:bg-gray-50"
          >
            {result ? "Close" : "Cancel"}
          </button>
          {preview && (
            <button
              type="button"
              disabled={busy || validCount === 0}
              onClick={handleImport}
              className="rounded bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy ? "Importing…" : `Save / Import All (${validCount})`}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
