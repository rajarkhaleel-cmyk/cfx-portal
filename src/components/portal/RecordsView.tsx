"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, FileUp, PackageCheck, Send, Trash2, Undo2 } from "lucide-react";
import VehicleGrid from "../VehicleGrid";
import ExportDialog from "../ExportDialog";
import { buildColumns, buildCollectionColumns, type TabKey } from "../columns";
import { canDelete, canDeleteRow, canEdit, canSend } from "@/types/database";
import { usePortal } from "./PortalProvider";

const EMPTY_TEXT: Record<TabKey, string> = {
  draft: "Nothing in Working. Add a new entry or import a file.",
  pending: "Nothing is pending verification.",
  passed: "No records have been verified yet.",
  collection: "No verified records in this box state yet.",
  daily: "No records for this day.",
};
const TITLE: Record<TabKey, string> = {
  draft: "Working Records",
  pending: "Pending Records",
  passed: "Verified Records",
  collection: "Collection Box",
  daily: "Daily Files",
};

type CollFilter = "all" | "empty" | "in_box" | "collected";

const field = "w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] text-slate-800 outline-none focus:border-indigo-500";

/** One full-page table view. The same component backs /working, /pending, /verified, /collection-box and /daily-files. */
export default function RecordsView({ tab, date, title }: { tab: TabKey; date?: string | null; title?: string }) {
  const router = useRouter();
  const p = usePortal();
  const { vehicles, profile, verifier } = p;
  const [search, setSearch] = useState("");
  const [collFilter, setCollFilter] = useState<CollFilter>("all");
  const [district, setDistrict] = useState("");
  const [station, setStation] = useState("");
  const [repeatOnly, setRepeatOnly] = useState(false);
  const [hasPerson, setHasPerson] = useState(false);

  const base = useMemo(
    () =>
      vehicles.filter((v) =>
        tab === "daily" ? v.date_of_entry === date : tab === "collection" ? v.status === "passed" : v.status === tab
      ),
    [vehicles, tab, date]
  );

  const districts = useMemo(() => Array.from(new Set(base.map((v) => v.district).filter(Boolean) as string[])).sort(), [base]);
  const stations = useMemo(() => Array.from(new Set(base.map((v) => v.traffic_station).filter(Boolean) as string[])).sort(), [base]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return base.filter(
      (v) =>
        (tab !== "collection" || collFilter === "all" || v.collection_status === collFilter) &&
        (!district || v.district === district) &&
        (!station || v.traffic_station === station) &&
        (!repeatOnly || v.visit_no > 1) &&
        (!hasPerson || !!(v.collected_by_name ?? "").trim()) &&
        (!q ||
          [
            v.jumper_no,
            v.registration_no,
            v.district,
            v.traffic_station,
            v.certificate_no,
            v.verified_by_name,
            v.document_status,
            v.collected_by_name,
            `visit ${v.visit_no}`,
            String(v.id),
          ]
            .filter(Boolean)
            .some((f) => String(f).toLowerCase().includes(q)))
    );
  }, [base, tab, search, collFilter, district, station, repeatOnly, hasPerson]);

  const filtered = !!(search.trim() || district || station || repeatOnly || hasPerson || (tab === "collection" && collFilter !== "all"));
  const activeFilters = [district, station, repeatOnly, hasPerson].filter(Boolean).length;
  const label = title ?? TITLE[tab];

  const columns = useMemo(
    () =>
      tab === "collection"
        ? buildCollectionColumns({
            busyId: p.busyId,
            canUndo: verifier,
            onPlace: (v) => void p.runCollection(v, "place"),
            onCollect: (v) => p.askCollect([v]),
            onReturn: (v) => void p.runCollection(v, "return_to_box"),
            onReset: (v) => void p.runCollection(v, "reset"),
            onSetPerson: p.setPerson,
            personSuggestions: p.suggest.collected_by_name,
          })
        : buildColumns(tab, {
            canEdit: (v) => canEdit(v, profile.id, profile.role),
            canDelete: (v) => canDeleteRow(v, profile.id, profile.role),
            canVerify: verifier,
            canSend: (v) => canSend(v, profile.id, profile.role),
            busyId: p.busyId,
            onSend: p.requestVerification,
            onApprove: p.approve,
            onUnverify: p.askUnverify,
            onSendBack: p.askSendBack,
            onView: (v) => router.push(`/records/${v.id}`),
            onEdit: (v) => router.push(`/records/${v.id}?edit=1`),
            onDelete: (v) => p.askDelete(v),
            onExport: p.exportOne,
            onSetPerson: p.setPerson,
            personSuggestions: p.suggest.collected_by_name,
          }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, verifier, p.busyId, profile.id, profile.role, p.suggest]
  );

  const ids = rows.map((r) => r.id);

  return (
    <section className="m-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white sm:m-5">
      {tab === "collection" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 text-sm">
          {(
            [
              ["all", "All verified", base.length],
              ["empty", "Empty Box / Empty File", base.filter((v) => v.collection_status === "empty").length],
              ["in_box", "In Collection Box", base.filter((v) => v.collection_status === "in_box").length],
              ["collected", "Collected (Out of Box)", base.filter((v) => v.collection_status === "collected").length],
            ] as const
          ).map(([key, text, n]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCollFilter(key)}
              className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                collFilter === key
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 active:bg-slate-100"
              }`}
            >
              {text} <span className="font-mono opacity-70">({n})</span>
            </button>
          ))}
        </div>
      )}
      <VehicleGrid
        key={`${tab}-${date ?? ""}`}
        title={label}
        data={rows}
        columns={columns}
        emptyText={EMPTY_TEXT[tab]}
        search={search}
        onSearchChange={setSearch}
        activeFilters={activeFilters}
        onRowClick={(v) => router.push(`/records/${v.id}`)}
        filterPanel={(close) => (
          <div className="space-y-2.5 p-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              District
              <select className={`${field} mt-1`} value={district} onChange={(e) => setDistrict(e.target.value)}>
                <option value="">All districts</option>
                {districts.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Traffic Station
              <select className={`${field} mt-1`} value={station} onChange={(e) => setStation(e.target.value)}>
                <option value="">All stations</option>
                {stations.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[13px] text-slate-700">
              <input type="checkbox" checked={repeatOnly} onChange={(e) => setRepeatOnly(e.target.checked)} /> Repeat visits only
            </label>
            <label className="flex items-center gap-2 text-[13px] text-slate-700">
              <input type="checkbox" checked={hasPerson} onChange={(e) => setHasPerson(e.target.checked)} /> Has a Collection Person
            </label>
            <div className="flex justify-between pt-1">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setDistrict("");
                  setStation("");
                  setRepeatOnly(false);
                  setHasPerson(false);
                }}
              >
                Clear
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={close}>
                Done
              </button>
            </div>
          </div>
        )}
        actions={
          <>
            {tab === "collection" && (
              <>
                <button
                  type="button"
                  disabled={!rows.some((r) => r.collection_status === "empty")}
                  onClick={() =>
                    void p
                      .collect(rows.filter((r) => r.collection_status === "empty"), "place")
                      .catch((e) => p.flash("err", e instanceof Error ? e.message : "Could not place in box"))
                  }
                  className="btn btn-primary"
                >
                  <span className="hidden sm:inline">Place all empty in box</span>
                  <span className="sm:hidden">Place all</span>
                </button>
                <button
                  type="button"
                  disabled={!rows.some((r) => r.collection_status !== "collected")}
                  onClick={() => p.askCollect(rows.filter((r) => r.collection_status !== "collected"))}
                  className="btn btn-primary"
                >
                  <PackageCheck className="h-4 w-4" />
                  <span className="hidden sm:inline">Collect all shown</span>
                </button>
              </>
            )}
            {tab === "draft" && rows.some((r) => canSend(r, profile.id, profile.role)) && (
              <button type="button" onClick={() => p.openBulk("sendAll", ids, label, filtered)} className="btn btn-primary">
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Request verification for all</span>
              </button>
            )}
            {tab === "pending" && verifier && (
              <>
                <button type="button" disabled={rows.length === 0} onClick={() => p.openBulk("sendBackAll", ids, label, filtered)} className="btn btn-pending">
                  <Undo2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Send all back</span>
                </button>
                <button type="button" disabled={rows.length === 0} onClick={() => p.openBulk("approveAll", ids, label, filtered)} className="btn btn-primary">
                  <CheckCheck className="h-4 w-4" />
                  <span className="hidden sm:inline">Approve all ({rows.length})</span>
                </button>
              </>
            )}
            {tab !== "collection" && (
              <button type="button" onClick={p.openImport} className="btn btn-secondary">
                <FileUp className="h-4 w-4" />
                <span className="hidden sm:inline">Import Excel</span>
              </button>
            )}
            {tab !== "collection" && canDelete(profile.role) && (
              <button
                type="button"
                data-variant="danger"
                disabled={rows.length === 0}
                onClick={() => p.openBulk("deleteAll", ids, label, filtered)}
                className="btn btn-secondary"
              >
                <Trash2 className="h-4 w-4" />
                <span className="hidden sm:inline">Delete all ({rows.length})</span>
              </button>
            )}
            <ExportDialog vehicles={vehicles} supabase={p.supabase} canSchedule={verifier} onNotify={p.flash} />
          </>
        }
      />
    </section>
  );
}
