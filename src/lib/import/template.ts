import { downloadBlob } from "@/lib/export/download";

export const TEMPLATE_FILENAME = "CFX_Portal_Import_Template.xlsx";
export const TEMPLATE_CSV_FILENAME = "CFX_Portal_Import_Template.csv";

/** Exact column headers of the Data Entry sheet (row 1). */
export const TEMPLATE_HEADERS = [
  "S.No",
  "Vehicle No",
  "Documents Original Submitted",
  "Date of Entry",
  "District",
  "Traffic Station",
  "Name",
] as const;

/** Prefix that marks the example row. The importer always ignores rows carrying it. */
export const SAMPLE_MARKER = "SAMPLE";

const DATA_ROWS = 500; // pre-formatted, ready-to-type rows

const WIDTHS = [8, 18, 46, 18, 18, 30, 24];

function today() {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

function isoToday() {
  return today().toISOString().slice(0, 10);
}

/** CSV fallback with the same headers (one clearly marked sample row, ignored on import). */
export function templateCsv(): string {
  return (
    TEMPLATE_HEADERS.join(",") +
    "\r\n" +
    `,${SAMPLE_MARKER}-ABC-123,"CNIC, Original Registration Book, Fitness Form",${isoToday()},Korangi,Korangi Traffic Section,Your Name\r\n`
  );
}

export async function downloadTemplateXlsx(): Promise<void> {
  const mod = await import("exceljs");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ExcelJS: any = (mod as any).default ?? mod;
  const wb = new ExcelJS.Workbook();
  wb.creator = "CFX Portal";
  wb.created = new Date();

  const headStyle = {
    font: { bold: true, color: { argb: "FFFFFFFF" }, size: 12 },
    fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } },
    alignment: { vertical: "middle", horizontal: "center", wrapText: true },
    border: { bottom: { style: "medium", color: { argb: "FF0F172A" } } },
  };

  // ---- Sheet 1: Data Entry (clean, ready for typing / pasting) -------------
  const ws = wb.addWorksheet("Data Entry", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = TEMPLATE_HEADERS.map((h, i) => ({ header: h, key: String(i), width: WIDTHS[i] }));
  const head = ws.getRow(1);
  head.height = 26;
  head.eachCell((c: { style: unknown }) => {
    c.style = headStyle;
  });
  for (let r = 2; r <= DATA_ROWS + 1; r++) {
    const row = ws.getRow(r);
    row.getCell(1).value = r - 1; // S.No (optional, ignored by the importer)
    row.getCell(1).alignment = { horizontal: "center" };
    row.getCell(2).numFmt = "@"; // Vehicle No stays text (no 1E+05 / lost zeros)
    row.getCell(3).numFmt = "@";
    row.getCell(4).numFmt = "yyyy-mm-dd"; // Date of Entry
    row.getCell(4).alignment = { horizontal: "center" };
    row.getCell(5).numFmt = "@";
    row.getCell(6).numFmt = "@";
    row.getCell(7).numFmt = "@";
    row.getCell(2).font = { bold: true };
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: TEMPLATE_HEADERS.length } };

  // ---- Sheet 2: Instructions & Sample --------------------------------------
  const ins = wb.addWorksheet("Instructions & Sample");
  ins.getColumn(1).width = 30;
  ins.getColumn(2).width = 16;
  ins.getColumn(3).width = 52;
  ins.getColumn(4).width = 18;
  ins.getColumn(5).width = 18;
  ins.getColumn(6).width = 30;
  ins.getColumn(7).width = 24;
  ins.mergeCells("A1:G1");
  ins.getCell("A1").value = "CFX Portal - Vehicle Import Template";
  ins.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF1E3A8A" } };
  ins.getRow(1).height = 28;

  const lines: [string, string, string][] = [
    ["Column", "Required?", "What to enter"],
    ["S.No", "Optional", "Serial number. Ignored by the importer - leave it as it is."],
    ["Vehicle No", "REQUIRED", "Number plate, e.g. ABC-123. Must be unique - duplicates are skipped."],
    ["Documents Original Submitted", "Optional", 'e.g. "CNIC, Original Registration Book, Fitness Form"'],
    ["Date of Entry", "Optional", "YYYY-MM-DD or DD-MM-YYYY. Leave blank to use the import date."],
    ["District", "Optional", "e.g. Korangi"],
    ["Traffic Station", "Optional", "e.g. Korangi Traffic Section"],
    ["Name", "Recommended", "Assistant / data entry operator who received the documents. If blank (or the column is missing) you can set one name for all rows in the import preview."],
  ];
  lines.forEach((l, i) => {
    const r = ins.getRow(3 + i);
    r.getCell(1).value = l[0];
    r.getCell(2).value = l[1];
    ins.mergeCells(3 + i, 3, 3 + i, 7);
    r.getCell(3).value = l[2];
    r.alignment = { vertical: "middle", wrapText: true };
    if (i === 0) {
      r.eachCell((c: { style: unknown }) => {
        c.style = headStyle;
      });
    } else {
      r.getCell(1).font = { bold: true };
      if (l[1] === "REQUIRED") r.getCell(2).font = { bold: true, color: { argb: "FFB91C1C" } };
    }
  });

  const tips = [
    "How to use:",
    "1. Go to the 'Data Entry' sheet and type or paste one vehicle per row, starting at row 2.",
    "2. Keep the header row exactly as it is. Do not rename, move or delete columns.",
    "3. Save the file (.xlsx or .csv) and upload it in CFX Portal > Import. You will see a preview before anything is saved.",
    "4. Empty rows, rows with only an S.No, and the sample row below are ignored automatically. You can edit or paste rows in the preview before saving.",
    "5. Imported vehicles land in the Working (draft) queue.",
  ];
  tips.forEach((t, i) => {
    ins.mergeCells(12 + i, 1, 12 + i, 7);
    const c = ins.getCell(12 + i, 1);
    c.value = t;
    c.alignment = { wrapText: true, vertical: "top" };
    if (i === 0) c.font = { bold: true, size: 12 };
  });

  const sh = ins.getRow(20);
  ins.getCell("A19").value = "Sample row (for reference only - NOT imported):";
  ins.getCell("A19").font = { bold: true };
  TEMPLATE_HEADERS.forEach((h, i) => {
    const c = sh.getCell(i + 1);
    c.value = h;
    c.style = headStyle;
  });
  const sr = ins.getRow(21);
  sr.getCell(1).value = 1;
  sr.getCell(2).value = `${SAMPLE_MARKER}-ABC-123`;
  sr.getCell(3).value = "CNIC, Original Registration Book, Fitness Form";
  sr.getCell(4).value = today();
  sr.getCell(4).numFmt = "yyyy-mm-dd";
  sr.getCell(5).value = "Korangi";
  sr.getCell(6).value = "Korangi Traffic Section";
  sr.getCell(7).value = "Your Name";
  sr.eachCell((c: { fill: unknown; font: unknown }) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
    c.font = { italic: true, color: { argb: "FF92400E" } };
  });

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    TEMPLATE_FILENAME
  );
}

export function downloadTemplateCsv(): void {
  downloadBlob(new Blob(["﻿" + templateCsv()], { type: "text/csv;charset=utf-8" }), TEMPLATE_CSV_FILENAME);
}
