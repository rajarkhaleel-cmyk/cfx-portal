import type { Vehicle } from "@/types/database";
import { downloadBlob } from "./download";
import { authorityName, exportColumns, TAB_TITLES, type ExportTab } from "./shared";

export async function exportXlsx(
  tab: ExportTab,
  rows: Vehicle[],
  filename: string,
  info?: string[]
): Promise<void> {
  const mod = await import("exceljs");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ExcelJS: any = (mod as any).default ?? mod;

  const wb = new ExcelJS.Workbook();
  wb.creator = authorityName();
  wb.created = new Date();

  const ws = wb.addWorksheet(TAB_TITLES[tab].slice(0, 31));
  const cols = exportColumns(tab);
  ws.columns = cols.map((c) => ({ header: c.header, key: c.header, width: c.width }));

  for (const v of rows) {
    const record: Record<string, string> = {};
    cols.forEach((c) => {
      record[c.header] = c.get(v);
    });
    ws.addRow(record);
  }

  ws.eachRow((row: any) => {
    row.alignment = { vertical: "top", wrapText: true };
  });
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };

  if (info && info.length > 0) {
    const meta = wb.addWorksheet("Export Info");
    meta.getColumn(1).width = 24;
    meta.getColumn(2).width = 60;
    meta.addRow(["Report", TAB_TITLES[tab]]);
    info.forEach((line) => {
      const i = line.indexOf(":");
      meta.addRow(i > 0 ? [line.slice(0, i), line.slice(i + 1).trim()] : [line, ""]);
    });
    meta.addRow(["Records", String(rows.length)]);
    meta.addRow(["Generated", new Date().toLocaleString("en-GB")]);
    meta.getColumn(1).font = { bold: true };
  }

  const buffer = await wb.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    filename
  );
}
