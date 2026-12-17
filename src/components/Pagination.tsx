"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

export const PAGE_SIZES = [25, 50, 100, 250] as const;

interface Props {
  page: number; // zero-based
  pageCount: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
}

/** 1 … 4 5 [6] 7 8 … 20 */
function windowed(page: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const set = new Set<number>([0, count - 1, page - 1, page, page + 1]);
  if (page <= 2) [1, 2, 3].forEach((n) => set.add(n));
  if (page >= count - 3) [count - 2, count - 3, count - 4].forEach((n) => set.add(n));
  const list = [...set].filter((n) => n >= 0 && n < count).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  list.forEach((n, i) => {
    if (i > 0 && n - list[i - 1] > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

const nav =
  "inline-grid h-8 w-8 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-300 active:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40";

/** Record range, page numbers, previous / next, first / last and page size. */
export default function Pagination({ page, pageCount, pageSize, total, onPage, onPageSize }: Props) {
  const from = total === 0 ? 0 : page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  const fmt = (n: number) => n.toLocaleString("en-US");

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
      <div className="flex items-center gap-3">
        <span className="tabular-nums" aria-live="polite">
          Showing <b className="text-slate-900">{fmt(from)}–{fmt(to)}</b> of <b className="text-slate-900">{fmt(total)}</b>
        </span>
        <label className="flex items-center gap-1.5">
          <span className="hidden sm:inline">Rows per page</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            aria-label="Rows per page"
            className="rounded-md border border-slate-200 bg-white px-1.5 py-1 text-xs text-slate-800 outline-none hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav aria-label="Pagination" className="flex items-center gap-1">
        <button type="button" className={nav} onClick={() => onPage(0)} disabled={page === 0} aria-label="First page" title="First page">
          <ChevronsLeft className="h-4 w-4" />
        </button>
        <button type="button" className={nav} onClick={() => onPage(page - 1)} disabled={page === 0} aria-label="Previous page" title="Previous page">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="hidden items-center gap-1 sm:flex">
          {windowed(page, pageCount).map((n, i) =>
            n === "gap" ? (
              <span key={`g${i}`} className="px-1 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => onPage(n)}
                aria-current={n === page ? "page" : undefined}
                className={`h-8 min-w-[2rem] rounded-md border px-2 text-xs font-medium tabular-nums ${
                  n === page
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300 active:bg-slate-100"
                }`}
              >
                {n + 1}
              </button>
            )
          )}
        </span>
        <span className="px-2 tabular-nums sm:hidden">
          {page + 1} / {Math.max(pageCount, 1)}
        </span>
        <button
          type="button"
          className={nav}
          onClick={() => onPage(page + 1)}
          disabled={page >= pageCount - 1}
          aria-label="Next page"
          title="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          className={nav}
          onClick={() => onPage(pageCount - 1)}
          disabled={page >= pageCount - 1}
          aria-label="Last page"
          title="Last page"
        >
          <ChevronsRight className="h-4 w-4" />
        </button>
      </nav>
    </div>
  );
}
