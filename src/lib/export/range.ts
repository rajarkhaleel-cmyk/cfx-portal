import type { ExportBasis, ExportPreset, ExportScopeKey, Vehicle } from "@/types/database";

/** What to export, and for which dates / times. Empty strings mean "not set". */
export interface ExportSelection {
  scope: ExportScopeKey;
  preset: ExportPreset;
  /** Which timestamp the date / time filter looks at */
  basis: ExportBasis;
  /** YYYY-MM-DD */
  fromDate: string;
  toDate: string;
  /** HH:MM (24 h) */
  fromTime: string;
  toTime: string;
}

export const SCOPE_LABEL: Record<ExportScopeKey, string> = {
  all: "All",
  verified: "Verified",
  pending: "Non-Verified (Working + Pending)",
  collection: "Collection Box",
};

export const PRESET_LABEL: Record<ExportPreset, string> = {
  today: "Today",
  tomorrow: "Tomorrow",
  all: "All Data",
  from_date: "From this date",
  date_range: "From date - To date",
};

export const BASIS_LABEL: Record<ExportBasis, string> = {
  entry: "Entry (date of entry + time logged)",
  verified: "Verified on",
  collected: "Collection Out",
};

const TZ = "Asia/Karachi";

export const isoDay = (d: Date): string => d.toLocaleDateString("en-CA", { timeZone: TZ });
export const todayIso = (): string => isoDay(new Date());
export const tomorrowIso = (): string => isoDay(new Date(Date.now() + 24 * 3600 * 1000));

export const emptySelection = (): ExportSelection => ({
  scope: "all",
  preset: "all",
  basis: "entry",
  fromDate: "",
  toDate: "",
  fromTime: "",
  toTime: "",
});

/** "HH:MM:SS" (database) or "HH:MM" -> "HH:MM" */
export const hhmm = (t: string | null | undefined): string => (t ? t.slice(0, 5) : "");

const parts = (iso: string) => {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("en-CA", { timeZone: TZ }),
    time: d.toLocaleTimeString("en-GB", { timeZone: TZ, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }),
  };
};

/** The timestamp the filter looks at. null = this record has no such timestamp. */
function stampOf(v: Vehicle, basis: ExportBasis): { day: string; time: string } | null {
  if (basis === "verified") return v.verified_at ? parts(v.verified_at) : null;
  if (basis === "collected") return v.collected_at ? parts(v.collected_at) : null;
  return { day: v.date_of_entry, time: parts(v.created_at).time };
}

/** Date window for the chosen preset (resolved against "now", so "today" / "tomorrow" stay relative). */
export function resolveDates(sel: ExportSelection): { from?: string; to?: string } {
  switch (sel.preset) {
    case "today":
      return { from: todayIso(), to: todayIso() };
    case "tomorrow":
      return { from: tomorrowIso(), to: tomorrowIso() };
    case "from_date":
      return { from: sel.fromDate || undefined };
    case "date_range":
      return { from: sel.fromDate || undefined, to: sel.toDate || undefined };
    default:
      return {};
  }
}

function timeOk(t: string, from: string, to: string): boolean {
  if (from && to) return from <= to ? t >= from && t <= to : t >= from || t <= to; // overnight window
  if (from) return t >= from;
  if (to) return t <= to;
  return true;
}

export function validateSelection(sel: ExportSelection): string | null {
  if (sel.preset === "from_date" && !sel.fromDate) return "Choose the date to export from.";
  if (sel.preset === "date_range") {
    if (!sel.fromDate || !sel.toDate) return "Choose both the From date and the To date.";
    if (sel.toDate < sel.fromDate) return "The To date cannot be before the From date.";
  }
  return null;
}

export function scopeRows(vehicles: Vehicle[], scope: ExportScopeKey): Vehicle[] {
  if (scope === "verified" || scope === "collection") return vehicles.filter((v) => v.status === "passed");
  if (scope === "pending") return vehicles.filter((v) => v.status !== "passed");
  return vehicles;
}

export function filterSelection(vehicles: Vehicle[], sel: ExportSelection): Vehicle[] {
  const base = scopeRows(vehicles, sel.scope);
  const { from, to } = resolveDates(sel);
  const timed = !!(sel.fromTime || sel.toTime);
  if (!from && !to && !timed) return base;
  return base.filter((v) => {
    const st = stampOf(v, sel.basis);
    if (!st) return false;
    if (from && st.day < from) return false;
    if (to && st.day > to) return false;
    return !timed || timeOk(st.time, sel.fromTime, sel.toTime);
  });
}

/** Human-readable lines printed in the export (Export Info sheet / report header). */
export function describeSelection(sel: ExportSelection): string[] {
  const { from, to } = resolveDates(sel);
  const dates =
    sel.preset === "all"
      ? "All dates"
      : from && to
        ? from === to
          ? from
          : `${from} to ${to}`
        : from
          ? `from ${from}`
          : to
            ? `up to ${to}`
            : "All dates";
  const lines = [`Scope: ${SCOPE_LABEL[sel.scope]}`, `Dates (${PRESET_LABEL[sel.preset]}): ${dates}`];
  if (sel.fromTime || sel.toTime) {
    lines.push(`Time of day: ${sel.fromTime || "00:00"} to ${sel.toTime || "23:59"}`);
  }
  if (sel.preset !== "all" || sel.fromTime || sel.toTime) lines.push(`Filtered on: ${BASIS_LABEL[sel.basis]}`);
  return lines;
}

/** Short file-name tag, e.g. "today", "2026-12-01_to_2026-12-05_0900-1400". */
export function fileTag(sel: ExportSelection): string {
  const { from, to } = resolveDates(sel);
  let tag = sel.preset === "all" ? "all" : from && to ? (from === to ? from : `${from}_to_${to}`) : from ? `from_${from}` : "range";
  if (sel.fromTime || sel.toTime) {
    tag += `_${(sel.fromTime || "0000").replace(":", "")}-${(sel.toTime || "2359").replace(":", "")}`;
  }
  return tag;
}
