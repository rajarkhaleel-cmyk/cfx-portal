"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CalendarClock, CalendarPlus, Clock, Download, FileSpreadsheet, FileText, Loader2, Trash2, XCircle } from "lucide-react";
import Modal from "./Modal";
import { exportSelection, type ExportFormat } from "@/lib/export";
import {
  BASIS_LABEL,
  PRESET_LABEL,
  SCOPE_LABEL,
  emptySelection,
  filterSelection,
  hhmm,
  scopeRows,
  tomorrowIso,
  todayIso,
  validateSelection,
  type ExportSelection,
} from "@/lib/export/range";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  setScheduleStatus,
} from "@/lib/vehicle-actions";
import type { ExportBasis, ExportPreset, ExportSchedule, ExportScopeKey, Vehicle } from "@/types/database";

interface Props {
  vehicles: Vehicle[];
  supabase: SupabaseClient;
  /** Inspector / admin: may save schedules and see the Schedule Time Table */
  canSchedule: boolean;
  onNotify: (kind: "ok" | "err", text: string) => void;
}

const SCOPES: ExportScopeKey[] = ["all", "verified", "pending", "collection"];
const PRESETS: ExportPreset[] = ["today", "tomorrow", "all", "from_date", "date_range"];
const FORMATS: { format: ExportFormat; label: string }[] = [
  { format: "xlsx", label: "Excel (.xlsx)" },
  { format: "docx", label: "Word (.docx)" },
  { format: "pdf", label: "PDF" },
];

const field =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

const pad = (n: number) => `${n}`.padStart(2, "0");
/** Date -> value for <input type="datetime-local"> in the browser's time zone */
const localInput = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const defaultRunAt = () => {
  const d = new Date(Date.now() + 3600 * 1000);
  d.setMinutes(0, 0, 0);
  return localInput(d);
};

const selOf = (s: ExportSchedule): ExportSelection => ({
  scope: s.scope,
  preset: s.preset,
  basis: s.basis,
  fromDate: s.from_date ?? "",
  toDate: s.to_date ?? "",
  fromTime: hhmm(s.from_time),
  toTime: hhmm(s.to_time),
});

/** Compact description of a selection's date / time window. */
function rangeText(sel: ExportSelection): string {
  let t = PRESET_LABEL[sel.preset];
  if (sel.preset === "from_date") t += ` ${sel.fromDate}`;
  if (sel.preset === "date_range") t = `${sel.fromDate} to ${sel.toDate}`;
  if (sel.fromTime || sel.toTime) t += ` · ${sel.fromTime || "00:00"}-${sel.toTime || "23:59"}`;
  return t;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function ExportDialog({ vehicles, supabase, canSchedule, onNotify }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"now" | "schedule">("now");
  const [sel, setSel] = useState<ExportSelection>(emptySelection());
  const [busy, setBusy] = useState<string | null>(null);
  const [schedules, setSchedules] = useState<ExportSchedule[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [runAt, setRunAt] = useState(defaultRunAt());
  const [schedFormat, setSchedFormat] = useState<ExportFormat>("xlsx");
  const [tick, setTick] = useState(0);
  const announced = useRef<Set<number>>(new Set());

  const refresh = useCallback(async () => {
    if (!canSchedule) return;
    try {
      setSchedules(await listSchedules(supabase));
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not load the schedule");
    } finally {
      setLoaded(true);
    }
  }, [canSchedule, supabase, onNotify]);

  // Load once, then check every minute for exports that have become due.
  useEffect(() => {
    void refresh();
    if (!canSchedule) return;
    const t = setInterval(() => {
      setTick((n) => n + 1);
      void refresh();
    }, 60_000);
    return () => clearInterval(t);
  }, [refresh, canSchedule]);

  const isDue = useCallback((s: ExportSchedule) => s.status === "scheduled" && new Date(s.run_at).getTime() <= Date.now(), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const due = useMemo(() => schedules.filter(isDue), [schedules, isDue, tick]);

  useEffect(() => {
    for (const s of due) {
      if (!announced.current.has(s.id)) {
        announced.current.add(s.id);
        onNotify("ok", `Scheduled export "${s.name}" is due. Open Export > Schedule Time Table and press Download Now.`);
      }
    }
  }, [due, onNotify]);

  const problem = validateSelection(sel);
  const matches = useMemo(() => (problem ? 0 : filterSelection(vehicles, sel).length), [vehicles, sel, problem]);
  const scopeCount = (s: ExportScopeKey) => scopeRows(vehicles, s).length;
  const set = (patch: Partial<ExportSelection>) => setSel((p) => ({ ...p, ...patch }));

  async function download(format: ExportFormat, selection: ExportSelection, key: string, schedule?: ExportSchedule) {
    setBusy(key);
    try {
      const n = await exportSelection(format, vehicles, selection);
      onNotify("ok", `Exported ${n} record${n === 1 ? "" : "s"} (${format.toUpperCase()}).`);
      if (schedule) {
        const updated = await setScheduleStatus(supabase, schedule.id, "done", true);
        setSchedules((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      }
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Export failed");
    } finally {
      setBusy(null);
    }
  }

  async function addSchedule() {
    if (problem) return onNotify("err", problem);
    const at = new Date(runAt);
    if (Number.isNaN(at.getTime())) return onNotify("err", "Choose when this export is due.");
    setBusy("add");
    try {
      const usesFrom = sel.preset === "from_date" || sel.preset === "date_range";
      const created = await createSchedule(supabase, {
        name: name.trim() || `${SCOPE_LABEL[sel.scope]} - ${PRESET_LABEL[sel.preset]}`,
        scope: sel.scope,
        preset: sel.preset,
        basis: sel.basis,
        from_date: usesFrom ? sel.fromDate : null,
        to_date: sel.preset === "date_range" ? sel.toDate : null,
        from_time: sel.fromTime || null,
        to_time: sel.toTime || null,
        format: schedFormat,
        run_at: at.toISOString(),
      });
      setSchedules((prev) => [...prev, created].sort((a, b) => a.run_at.localeCompare(b.run_at)));
      setName("");
      setTab("schedule");
      onNotify("ok", `Added to the Schedule Time Table: ${created.name}.`);
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not save the schedule");
    } finally {
      setBusy(null);
    }
  }

  async function cancel(s: ExportSchedule) {
    try {
      const u = await setScheduleStatus(supabase, s.id, "cancelled");
      setSchedules((prev) => prev.map((p) => (p.id === u.id ? u : p)));
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not cancel");
    }
  }

  async function remove(s: ExportSchedule) {
    try {
      await deleteSchedule(supabase, s.id);
      setSchedules((prev) => prev.filter((p) => p.id !== s.id));
    } catch (err) {
      onNotify("err", err instanceof Error ? err.message : "Could not delete");
    }
  }

  const statusBadge = (s: ExportSchedule) => {
    const d = isDue(s);
    const cls =
      s.status === "done"
        ? "bg-emerald-100 text-emerald-700"
        : s.status === "cancelled"
          ? "bg-slate-100 text-slate-500"
          : d
            ? "bg-rose-100 text-rose-700"
            : "bg-sky-100 text-sky-700";
    const text = s.status === "done" ? "Done" : s.status === "cancelled" ? "Cancelled" : d ? "Due now" : "Upcoming";
    return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>;
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="relative inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50"
      >
        <Download className="h-4 w-4" />
        Export
        {due.length > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {due.length}
          </span>
        )}
      </button>

      {open && (
        <Modal
          title="Export"
          subtitle="Choose what to export and for which dates and times. Excel, Word and PDF are supported."
          onClose={() => setOpen(false)}
          full
        >
          {canSchedule && (
            <div className="mb-5 flex gap-1 border-b border-slate-100">
              {(
                [
                  ["now", "Export now", Download],
                  ["schedule", `Schedule Time Table (${schedules.filter((s) => s.status === "scheduled").length})`, CalendarClock],
                ] as const
              ).map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium ${
                    tab === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                  {k === "schedule" && due.length > 0 && (
                    <span className="rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">{due.length} due</span>
                  )}
                </button>
              ))}
            </div>
          )}

          {tab === "now" && (
            <div className="space-y-5">
              {/* 1. what */}
              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-800">1. What to export</h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {SCOPES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => set({ scope: s })}
                      className={`rounded-xl border p-3 text-left transition ${
                        sel.scope === s ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-100" : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <p className="text-sm font-semibold text-slate-800">{SCOPE_LABEL[s]}</p>
                      <p className="text-xs text-slate-500">{scopeCount(s)} records</p>
                    </button>
                  ))}
                </div>
              </section>

              {/* 2. when */}
              <section>
                <h3 className="mb-2 text-sm font-semibold text-slate-800">2. Which dates</h3>
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => set({ preset: p })}
                      className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                        sel.preset === p
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"
                      }`}
                    >
                      {PRESET_LABEL[p]}
                      {p === "today" && <span className="ml-1 opacity-70">({todayIso()})</span>}
                      {p === "tomorrow" && <span className="ml-1 opacity-70">({tomorrowIso()})</span>}
                    </button>
                  ))}
                </div>
                {(sel.preset === "from_date" || sel.preset === "date_range") && (
                  <div className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2">
                    <label className="text-xs font-medium text-slate-600">
                      {sel.preset === "from_date" ? "From which date" : "From date"}
                      <input type="date" value={sel.fromDate} onChange={(e) => set({ fromDate: e.target.value })} className={`${field} mt-1`} />
                    </label>
                    {sel.preset === "date_range" && (
                      <label className="text-xs font-medium text-slate-600">
                        To date
                        <input
                          type="date"
                          value={sel.toDate}
                          min={sel.fromDate || undefined}
                          onChange={(e) => set({ toDate: e.target.value })}
                          className={`${field} mt-1`}
                        />
                      </label>
                    )}
                  </div>
                )}
              </section>

              <section>
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Clock className="h-4 w-4 text-slate-400" />
                  3. Exact time range (optional)
                </h3>
                <div className="grid max-w-2xl gap-3 sm:grid-cols-3">
                  <label className="text-xs font-medium text-slate-600">
                    From time
                    <input type="time" value={sel.fromTime} onChange={(e) => set({ fromTime: e.target.value })} className={`${field} mt-1`} />
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    To time
                    <input type="time" value={sel.toTime} onChange={(e) => set({ toTime: e.target.value })} className={`${field} mt-1`} />
                  </label>
                  <label className="text-xs font-medium text-slate-600">
                    Filter on
                    <select value={sel.basis} onChange={(e) => set({ basis: e.target.value as ExportBasis })} className={`${field} mt-1`}>
                      {(Object.keys(BASIS_LABEL) as ExportBasis[]).map((b) => (
                        <option key={b} value={b}>
                          {BASIS_LABEL[b]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  The time window applies to every selected day (09:00 to 14:00 means those hours on each day). Leave both empty for the whole day.
                  Times are Pakistan time (Asia/Karachi).
                  {(sel.fromTime || sel.toTime) && (
                    <button type="button" onClick={() => set({ fromTime: "", toTime: "" })} className="ml-2 font-medium text-indigo-600 hover:underline">
                      Clear times
                    </button>
                  )}
                </p>
              </section>

              {/* 4. download */}
              <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className={`mb-3 text-sm font-medium ${problem ? "text-rose-700" : matches === 0 ? "text-amber-700" : "text-emerald-700"}`}>
                  {problem ?? `${matches} record${matches === 1 ? "" : "s"} match this selection.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {FORMATS.map(({ format, label }) => (
                    <button
                      key={format}
                      type="button"
                      disabled={!!busy || !!problem || matches === 0}
                      onClick={() => void download(format, sel, `now-${format}`)}
                      className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busy === `now-${format}` ? <Loader2 className="h-4 w-4 animate-spin" /> : format === "xlsx" ? <FileSpreadsheet className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                      Download {label}
                    </button>
                  ))}
                </div>
              </section>

              {canSchedule && (
                <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
                  <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <CalendarPlus className="h-4 w-4 text-indigo-600" />
                    Add this selection to the Schedule Time Table
                  </h3>
                  <p className="mb-3 text-xs text-slate-500">
                    The portal reminds you when it is due (while it is open) and you press Download Now. Files are created in your browser, nothing is stored on a server.
                    &quot;Today&quot; and &quot;Tomorrow&quot; are worked out on the day you download.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <label className="text-xs font-medium text-slate-600 sm:col-span-2">
                      Name
                      <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder={`${SCOPE_LABEL[sel.scope]} - ${PRESET_LABEL[sel.preset]}`} className={`${field} mt-1`} />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      Due on
                      <input type="datetime-local" value={runAt} onChange={(e) => setRunAt(e.target.value)} className={`${field} mt-1`} />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      Format
                      <select value={schedFormat} onChange={(e) => setSchedFormat(e.target.value as ExportFormat)} className={`${field} mt-1`}>
                        {FORMATS.map((f) => (
                          <option key={f.format} value={f.format}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={busy === "add" || !!problem}
                    onClick={() => void addSchedule()}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl border border-indigo-300 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    {busy === "add" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Add to schedule
                  </button>
                </section>
              )}
            </div>
          )}

          {tab === "schedule" && canSchedule && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Where and when each export is downloaded: the dataset, the date and time range, the format and the due time. Press <b>Download Now</b> at any time.
              </p>
              <div className="overflow-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[60rem] border-collapse text-sm">
                  <thead className="bg-slate-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Name</th>
                      <th className="px-3 py-2.5">Dataset</th>
                      <th className="px-3 py-2.5">Dates / time range</th>
                      <th className="px-3 py-2.5">Format</th>
                      <th className="px-3 py-2.5">Due</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Last download</th>
                      <th className="px-3 py-2.5">Created by</th>
                      <th className="px-3 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!loaded && (
                      <tr>
                        <td colSpan={9} className="px-3 py-8 text-center text-slate-400">
                          Loading…
                        </td>
                      </tr>
                    )}
                    {loaded && schedules.length === 0 && (
                      <tr>
                        <td colSpan={9} className="px-3 py-10 text-center text-slate-500">
                          Nothing scheduled yet. Choose a selection under &quot;Export now&quot; and add it to the schedule.
                        </td>
                      </tr>
                    )}
                    {schedules.map((s) => {
                      const selection = selOf(s);
                      return (
                        <tr key={s.id} className="border-t border-slate-100 align-middle">
                          <td className="px-3 py-2 font-medium text-slate-800">{s.name}</td>
                          <td className="px-3 py-2">{SCOPE_LABEL[s.scope]}</td>
                          <td className="px-3 py-2 text-xs">{rangeText(selection)}</td>
                          <td className="px-3 py-2 uppercase">{s.format}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-xs">{when(s.run_at)}</td>
                          <td className="px-3 py-2">{statusBadge(s)}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-500">{s.last_run_at ? when(s.last_run_at) : "—"}</td>
                          <td className="px-3 py-2 text-xs text-slate-500">{s.created_by_name ?? "—"}</td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!!busy || s.status === "cancelled"}
                                onClick={() => void download(s.format, selection, `s-${s.id}`, s)}
                                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                              >
                                {busy === `s-${s.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                                Download Now
                              </button>
                              {s.status === "scheduled" && (
                                <button type="button" title="Cancel" onClick={() => void cancel(s)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                                  <XCircle className="h-4 w-4" />
                                </button>
                              )}
                              <button type="button" title="Delete" onClick={() => void remove(s)} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
