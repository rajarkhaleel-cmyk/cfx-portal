"use client";

import { useEffect, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Filter, Inbox, Plus, Search } from "lucide-react";
import Popover from "./Popover";
import type { Vehicle } from "@/types/database";
import Pagination, { PAGE_SIZES } from "./Pagination";

const SIZE_KEY = "cfx-page-size-v2";
const STICKY: Record<string, string> = {
  menu: "col-sticky col-sticky-0",
  verification: "col-sticky col-sticky-1 col-edge",
  "collection-actions": "col-sticky col-sticky-0 col-edge",
};

interface Props {
  data: Vehicle[];
  columns: ColumnDef<Vehicle, any>[];
  emptyText: string;
  search: string;
  onSearchChange: (v: string) => void;
  actions?: React.ReactNode;
  /** Left-aligned table title in the header bar */
  title: string;
  /** Filter panel content; the Filter button shows when given */
  filterPanel?: (close: () => void) => React.ReactNode;
  /** Number of active filters (badge on the Filter button) */
  activeFilters?: number;
  /** Clicking a row (not a button / link inside it) opens the record */
  onRowClick?: (v: Vehicle) => void;
  /** Show the "+ New Entry" action in the header bar */
  showNew?: boolean;
}

/** Notebook-style grid: sticky header, ruled rows, sortable columns, search. */
export default function VehicleGrid({ data, columns, emptyText, search, onSearchChange, actions, title, filterPanel, activeFilters = 0, onRowClick, showNew = false }: Props) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "id", desc: true }]);

  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState<number>(20);
  const scroller = useRef<HTMLDivElement>(null);

  // remembered page size (per browser)
  useEffect(() => {
    try {
      const n = Number(localStorage.getItem(SIZE_KEY));
      if ((PAGE_SIZES as readonly number[]).includes(n)) setPageSize(n);
    } catch {
      /* ignore */
    }
  }, []);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, pagination: { pageIndex, pageSize } },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    // live refreshes replace `data` often: keep the reader on the same page
    autoResetPageIndex: false,
  });

  const total = data.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const rows = table.getRowModel().rows;

  // searching / sorting starts from page 1; shrinking data (delete, filter) never leaves an empty page
  useEffect(() => setPageIndex(0), [search, sorting]);
  useEffect(() => {
    if (pageIndex > pageCount - 1) setPageIndex(pageCount - 1);
  }, [pageIndex, pageCount]);

  const goPage = (p: number) => {
    setPageIndex(Math.min(Math.max(0, p), pageCount - 1));
    scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
  };
  const changeSize = (n: number) => {
    setPageSize(n);
    setPageIndex(0);
    try {
      localStorage.setItem(SIZE_KEY, String(n));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Table header bar: title left; filter, rows per page, pager and New Entry right */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 px-4 py-3">
        <h2 className="text-[15px] font-semibold text-slate-900">
          {title} <span className="ml-1 font-mono text-[13px] font-normal text-slate-500">({total.toLocaleString("en-US")})</span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {filterPanel && (
            <Popover
              align="end"
              trigger={({ toggle, props }) => (
                <button type="button" {...props} onClick={toggle} className="btn btn-secondary relative !px-2.5" title="Filter" aria-label="Filter">
                  <Filter className="h-4 w-4" />
                  {activeFilters > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-indigo-600 px-1 font-mono text-[10px] text-white">
                      {activeFilters}
                    </span>
                  )}
                </button>
              )}
            >
              {(close) => <div className="w-72 p-2">{filterPanel(close)}</div>}
            </Popover>
          )}
          <label className="flex items-center">
            <span className="sr-only">Rows per page</span>
            <select
              value={pageSize}
              onChange={(e) => changeSize(Number(e.target.value))}
              className="btn btn-secondary cursor-pointer !pr-2 font-medium outline-none"
              aria-label="Rows per page"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  Show {n} results
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-secondary !px-1.5" onClick={() => goPage(pageIndex - 1)} disabled={pageIndex === 0} aria-label="Previous page" title="Previous page">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[4.5rem] text-center font-mono text-xs tabular-nums text-slate-600">
              {pageIndex + 1} / {pageCount}
            </span>
            <button type="button" className="btn btn-secondary !px-1.5" onClick={() => goPage(pageIndex + 1)} disabled={pageIndex >= pageCount - 1} aria-label="Next page" title="Next page">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {showNew && (
            <Link href="/new-entry" className="btn btn-primary">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New Entry</span>
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search vehicle no, documents, district, station, name…"
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {actions}
        </div>
      </div>

      <div ref={scroller} className="thin-scroll min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[1100px] border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const sortable = header.column.getCanSort();
                  const dir = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      onClick={sortable ? header.column.getToggleSortingHandler() : undefined}
                      className={`whitespace-nowrap border-b border-slate-200 px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${
                        sortable ? "cursor-pointer select-none hover:text-slate-800" : ""
                      } ${STICKY[header.column.id] ?? ""}`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sortable &&
                          (dir === "asc" ? (
                            <ArrowUp className="h-3 w-3 text-indigo-600" />
                          ) : dir === "desc" ? (
                            <ArrowDown className="h-3 w-3 text-indigo-600" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-300" />
                          ))}
                      </span>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} style={{ position: "static" }} className="px-4 py-16 text-center">
                  <Inbox className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-sm text-slate-500">{emptyText}</p>
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={
                    onRowClick
                      ? (e) => {
                          if ((e.target as HTMLElement).closest("button, a, input, select, textarea, label, [role=menu]")) return;
                          onRowClick(row.original);
                        }
                      : undefined
                  }
                  className={`border-b border-slate-100 bg-white transition-colors hover:bg-indigo-50/60 ${onRowClick ? "cursor-pointer" : ""}`}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={`whitespace-nowrap px-3.5 py-2 align-middle text-[13px] text-slate-700 ${STICKY[cell.column.id] ?? ""}`}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination
        page={pageIndex}
        pageCount={pageCount}
        pageSize={pageSize}
        total={total}
        onPage={goPage}
      />
    </div>
  );
}
