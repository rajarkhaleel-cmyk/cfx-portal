import type { Vehicle } from "@/types/database";
import { describeSelection, fileTag, filterSelection, validateSelection, type ExportSelection } from "./range";
import { fileStamp, safeName, type ExportFormat, type ExportTab } from "./shared";

export type { ExportFormat, ExportTab } from "./shared";

/** Export a whole list (the rows currently shown in a tab). */
export async function exportList(
  format: ExportFormat,
  tab: ExportTab,
  rows: Vehicle[],
  opts?: { tag?: string; info?: string[] }
): Promise<void> {
  if (rows.length === 0) throw new Error("There are no rows to export.");
  const kind = tab === "all" ? "complete" : tab === "passed" ? "verified" : tab === "collection" ? "collection" : "non-verified";
  const name = `cfx-${kind}-${opts?.tag ?? fileStamp()}.${format}`;
  const info = opts?.info;

  if (format === "xlsx") {
    const { exportXlsx } = await import("./xlsx");
    return exportXlsx(tab, rows, name, info);
  }
  if (format === "pdf") {
    const { exportListPdf } = await import("./pdf");
    return exportListPdf(tab, rows, name, info);
  }
  const { exportListDocx } = await import("./docx");
  return exportListDocx(tab, rows, name, info);
}

/** Export what a selection (scope + date / time range) matches. */
export async function exportSelection(
  format: ExportFormat,
  vehicles: Vehicle[],
  sel: ExportSelection
): Promise<number> {
  const problem = validateSelection(sel);
  if (problem) throw new Error(problem);
  const rows = filterSelection(vehicles, sel).sort((a, b) => a.id - b.id);
  if (rows.length === 0) throw new Error("No records match this selection, so there is nothing to export.");
  const tab: ExportTab = sel.scope === "verified" ? "passed" : sel.scope;
  await exportList(format, tab, rows, { tag: fileTag(sel), info: describeSelection(sel) });
  return rows.length;
}

/**
 * Export a single record.
 * Passed vehicles -> e-certificate (PDF / Word) ; other records -> record sheet.
 * Excel always exports the record as a one-row sheet.
 */
export async function exportRecord(
  format: ExportFormat,
  tab: ExportTab,
  v: Vehicle
): Promise<void> {
  const plate = safeName(v.registration_no);
  const isCert = v.status === "passed" && !!v.certificate_no;
  const base = isCert ? `${plate}-certificate` : `${plate}-record`;
  const name = `${base}.${format}`;

  if (format === "xlsx") {
    const { exportXlsx } = await import("./xlsx");
    return exportXlsx(tab, [v], name);
  }
  if (format === "pdf") {
    const m = await import("./pdf");
    return isCert ? m.exportCertificatePdf(v, name) : m.exportRecordPdf(v, name);
  }
  const m = await import("./docx");
  return isCert ? m.exportCertificateDocx(v, name) : m.exportRecordDocx(v, name);
}
