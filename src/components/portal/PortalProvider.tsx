"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import {
  collectionUpdate,
  deleteVehicle,
  deleteVehicles,
  importVehicles,
  moveAll,
  sendBackToWorking,
  sendForVerification,
  setCollectionPerson,
  setVerification,
  updateVehicle,
  type CollectionAction,
  type ImportResult,
  type ImportRow,
} from "@/lib/vehicle-actions";
import { exportRecord, type ExportFormat } from "@/lib/export";
import { suggestionsFor, type SuggestField } from "@/lib/suggestions";
import { visitCounts } from "@/lib/visits";
import { canVerify, type Profile, type Vehicle, type VehicleInput } from "@/types/database";
import ConfirmModal from "../ConfirmModal";
import CollectModal from "../CollectModal";
import RequestCollectionModal from "../RequestCollectionModal";
import ImportModal from "../ImportModal";

export const todayIso = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });
/** Calendar day (Karachi) of a timestamp, YYYY-MM-DD */
export const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

export interface Counts {
  total: number;
  draft: number;
  pending: number;
  passed: number;
  awaiting: number;
  today: number;
  verifiedToday: number;
  collectedToday: number;
  mineToday: number;
}

type BulkAction = "deleteAll" | "approveAll" | "sendBackAll" | "sendAll";

type Dialog =
  | { kind: "delete"; vehicle: Vehicle; after?: () => void }
  | { kind: "unverify"; vehicle: Vehicle }
  | { kind: "sendBack"; vehicle: Vehicle }
  | { kind: "requestCollection"; vehicle: Vehicle }
  | { kind: "collect"; vehicles: Vehicle[] }
  | { kind: "import" }
  | { kind: "bulk"; action: BulkAction; ids: number[]; listLabel: string; filtered: boolean }
  | null;

export interface Portal {
  profile: Profile;
  verifier: boolean;
  displayName: string;
  vehicles: Vehicle[];
  counts: Counts;
  suggest: Record<SuggestField, string[]>;
  vCounts: Map<string, number>;
  busyId: number | null;
  entryStage: "draft" | "pending";
  flash: (kind: "ok" | "err", text: string) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
  supabase: ReturnType<typeof createClient>;
  // record actions (each reuses the existing database calls)
  saveEdit: (id: number, input: VehicleInput) => Promise<void>;
  setPerson: (v: Vehicle, name: string) => Promise<void>;
  addBatch: (rows: ImportRow[]) => Promise<ImportResult>;
  exportOne: (v: Vehicle, format: ExportFormat) => Promise<void>;
  requestVerification: (v: Vehicle) => void;
  approve: (v: Vehicle) => void;
  askUnverify: (v: Vehicle) => void;
  askSendBack: (v: Vehicle) => void;
  askDelete: (v: Vehicle, after?: () => void) => void;
  collect: (vs: Vehicle[], action: CollectionAction, collector?: string) => Promise<void>;
  runCollection: (v: Vehicle, action: CollectionAction) => Promise<void>;
  askCollect: (vs: Vehicle[]) => void;
  openImport: () => void;
  openBulk: (action: BulkAction, ids: number[], listLabel: string, filtered: boolean) => void;
}

const Ctx = createContext<Portal | null>(null);

export function usePortal(): Portal {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePortal must be used inside <PortalProvider>");
  return v;
}

interface Props {
  profile: Profile;
  initialVehicles: Vehicle[];
  children: React.ReactNode;
}

/**
 * One source of truth for every page: the register, live updates, counters, toasts and the
 * confirm dialogs. Because the sidebar, header, dashboard cards and tables all read from here,
 * counts stay identical everywhere the moment a record changes.
 */
export default function PortalProvider({ profile, initialVehicles, children }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const verifier = canVerify(profile.role);
  const displayName = profile.full_name || profile.email || "User";
  /** Assistants log into the working queue; inspectors / admins may enter straight into the verification queue. */
  const entryStage = verifier ? "pending" : "draft";

  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.from("vehicles").select("*").order("id", { ascending: false });
    if (error) flash("err", error.message);
    else setVehicles((data ?? []) as Vehicle[]);
  }, [supabase, flash]);

  // Live updates: counters and lists follow changes made by anyone else.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel("vehicles-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "vehicles" }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void refresh(), 350);
      })
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [supabase, refresh]);

  const upsertLocal = useCallback(
    (v: Vehicle) =>
      setVehicles((prev) => (prev.some((p) => p.id === v.id) ? prev.map((p) => (p.id === v.id ? v : p)) : [v, ...prev])),
    []
  );

  // ---- actions (same database calls as before) -------------------------
  const saveEdit = async (id: number, input: VehicleInput) => {
    try {
      upsertLocal(await updateVehicle(supabase, id, input));
      flash("ok", "Entry updated.");
    } catch (err) {
      await refresh();
      throw err;
    }
  };

  const setPerson = async (v: Vehicle, name: string) => {
    try {
      upsertLocal(await setCollectionPerson(supabase, v.id, name));
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Could not save Collection Person.");
    }
  };

  const removeOne = async (v: Vehicle) => {
    try {
      await deleteVehicle(supabase, v.id);
      setVehicles((prev) => prev.filter((p) => p.id !== v.id));
      flash("ok", `${v.jumper_no} deleted.`);
    } catch (err) {
      await refresh();
      throw err;
    }
  };

  const setVerified = async (v: Vehicle, verified: boolean) => {
    setBusyId(v.id);
    try {
      const updated = await setVerification(supabase, v.id, verified);
      upsertLocal(updated);
      flash(
        "ok",
        verified
          ? `Approved. Certificate ${updated.certificate_no} issued for ${updated.jumper_no}.`
          : `${updated.jumper_no} returned to Pending.`
      );
    } catch (err) {
      await refresh();
      flash("err", err instanceof Error ? err.message : "Could not change verification");
    } finally {
      setBusyId(null);
    }
  };

  const sendOne = async (v: Vehicle) => {
    setBusyId(v.id);
    try {
      upsertLocal(await sendForVerification(supabase, v.id));
      flash("ok", `Verification requested for ${v.jumper_no}. It is now in Pending.`);
    } catch (err) {
      await refresh();
      flash("err", err instanceof Error ? err.message : "Could not request verification");
    } finally {
      setBusyId(null);
    }
  };

  /** Request Verification step 1: the single Collection field is filled first (prompted when blank). */
  const requestVerification = (v: Vehicle) => {
    if ((v.collected_by_name ?? "").trim()) void sendOne(v);
    else setDialog({ kind: "requestCollection", vehicle: v });
  };

  const requestWithCollection = async (v: Vehicle, collection: string) => {
    if (collection && collection !== (v.collected_by_name ?? "")) {
      upsertLocal(await setCollectionPerson(supabase, v.id, collection));
    }
    try {
      upsertLocal(await sendForVerification(supabase, v.id));
    } catch (err) {
      await refresh();
      throw err;
    }
    flash("ok", `Verification requested for ${v.jumper_no}. It is now in Pending.`);
  };

  const sendBackOne = async (v: Vehicle) => {
    setBusyId(v.id);
    try {
      upsertLocal(await sendBackToWorking(supabase, v.id));
      flash("ok", `${v.jumper_no} sent back to Working. You can edit it and request verification again.`);
    } catch (err) {
      await refresh();
      flash("err", err instanceof Error ? err.message : "Could not send back");
    } finally {
      setBusyId(null);
    }
  };

  const runBulk = async (action: BulkAction, ids: number[]) => {
    try {
      if (action === "deleteAll") {
        const n = await deleteVehicles(supabase, ids);
        setVehicles((prev) => prev.filter((p) => !ids.includes(p.id)));
        flash("ok", `${n} record(s) deleted.`);
        return;
      }
      const [from, to] = action === "sendAll" ? (["draft", "pending"] as const) : action === "approveAll" ? (["pending", "passed"] as const) : (["pending", "draft"] as const);
      const moved = await moveAll(supabase, ids, from, to);
      moved.forEach(upsertLocal);
      const n = moved.length;
      flash(
        "ok",
        action === "sendAll"
          ? `${n} entr${n === 1 ? "y" : "ies"}: verification requested. Now in Pending.`
          : action === "approveAll"
            ? `Approved ${n} record${n === 1 ? "" : "s"}. Certificates issued.`
            : `${n} record${n === 1 ? "" : "s"} sent back to Working.`
      );
    } catch (err) {
      await refresh();
      throw err;
    }
  };

  const addBatch = async (rows: ImportRow[]) => {
    const res = await importVehicles(supabase, rows, entryStage);
    res.inserted.forEach(upsertLocal);
    if (res.inserted.length > 0) {
      const n = res.inserted.length;
      flash(
        res.failed.length === 0 ? "ok" : "err",
        res.failed.length === 0
          ? `${n} entr${n === 1 ? "y" : "ies"} saved successfully!`
          : `${n} saved, ${res.failed.length} could not be saved.`
      );
      if (res.failed.length === 0) router.push(entryStage === "draft" ? "/working" : "/pending");
    }
    return res;
  };

  const importRows = async (rows: ImportRow[]) => {
    const res = await importVehicles(supabase, rows, entryStage);
    res.inserted.forEach(upsertLocal);
    if (res.inserted.length > 0) {
      flash("ok", `Imported ${res.inserted.length} record(s) into ${entryStage === "draft" ? "Working" : "Pending"}.`);
      router.push(entryStage === "draft" ? "/working" : "/pending");
    }
    return res;
  };

  const collect = async (vs: Vehicle[], action: CollectionAction, collector?: string) => {
    const updated = await collectionUpdate(supabase, vs.map((v) => v.id), action, collector);
    updated.forEach(upsertLocal);
    const n = updated.length;
    const noun = `${n} record${n === 1 ? "" : "s"}`;
    flash(
      "ok",
      action === "place"
        ? `${noun} placed in the Collection Box.`
        : action === "collect"
          ? `${noun} collected by ${collector}. Out of the box.`
          : action === "return_to_box"
            ? `${noun} returned to the Collection Box.`
            : `${noun} reset to Empty Box.`
    );
  };

  const runCollection = async (v: Vehicle, action: CollectionAction) => {
    setBusyId(v.id);
    try {
      await collect([v], action);
    } catch (err) {
      await refresh();
      flash("err", err instanceof Error ? err.message : "Could not update the collection box");
    } finally {
      setBusyId(null);
    }
  };

  const exportOne = async (v: Vehicle, format: ExportFormat) => {
    try {
      await exportRecord(format, "all", v);
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Export failed");
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  // ---- derived ---------------------------------------------------------
  const counts = useMemo<Counts>(() => {
    const today = todayIso();
    return {
      total: vehicles.length,
      draft: vehicles.filter((v) => v.status === "draft").length,
      pending: vehicles.filter((v) => v.status === "pending").length,
      passed: vehicles.filter((v) => v.status === "passed").length,
      awaiting: vehicles.filter((v) => v.status === "passed" && v.collection_status !== "collected").length,
      today: vehicles.filter((v) => v.date_of_entry === today).length,
      verifiedToday: vehicles.filter((v) => v.verified_at && dayOf(v.verified_at) === today).length,
      collectedToday: vehicles.filter((v) => v.collected_at && dayOf(v.collected_at) === today).length,
      mineToday: vehicles.filter((v) => v.date_of_entry === today && v.created_by === profile.id).length,
    };
  }, [vehicles, profile.id]);

  const vCounts = useMemo(() => visitCounts(vehicles), [vehicles]);

  const suggest = useMemo(() => {
    const fields: SuggestField[] = [
      "registration_no",
      "document_status",
      "district",
      "traffic_station",
      "collected_by_or_operator_name",
      "collected_by_name",
    ];
    return Object.fromEntries(fields.map((f) => [f, suggestionsFor(vehicles, f)])) as Record<SuggestField, string[]>;
  }, [vehicles]);

  const value: Portal = {
    profile,
    verifier,
    displayName,
    vehicles,
    counts,
    suggest,
    vCounts,
    busyId,
    entryStage,
    flash,
    refresh,
    signOut,
    supabase,
    saveEdit,
    setPerson,
    addBatch,
    exportOne,
    requestVerification,
    approve: (v) => void setVerified(v, true),
    askUnverify: (v) => setDialog({ kind: "unverify", vehicle: v }),
    askSendBack: (v) => setDialog({ kind: "sendBack", vehicle: v }),
    askDelete: (v, after) => setDialog({ kind: "delete", vehicle: v, after }),
    collect,
    runCollection,
    askCollect: (vs) => setDialog({ kind: "collect", vehicles: vs }),
    openImport: () => setDialog({ kind: "import" }),
    openBulk: (action, ids, listLabel, filtered) => setDialog({ kind: "bulk", action, ids, listLabel, filtered }),
  };

  const close = () => setDialog(null);
  const bulk = dialog?.kind === "bulk" ? dialog : null;
  const n = bulk?.ids.length ?? 0;

  return (
    <Ctx.Provider value={value}>
      {children}

      <AnimatePresence>
        {dialog?.kind === "requestCollection" && (
          <RequestCollectionModal
            key="request-collection"
            plate={dialog.vehicle.jumper_no}
            initial={dialog.vehicle.collected_by_name ?? ""}
            suggestions={suggest.collected_by_name}
            onSubmit={(c) => requestWithCollection(dialog.vehicle, c)}
            onClose={close}
          />
        )}
        {dialog?.kind === "collect" && (
          <CollectModal
            key="collect"
            plates={dialog.vehicles.map((v) => v.jumper_no)}
            suggestions={suggest.collected_by_name}
            onSubmit={(name) => collect(dialog.vehicles, "collect", name)}
            onClose={close}
          />
        )}
        {dialog?.kind === "import" && (
          <ImportModal
            key="import"
            defaultName=""
            suggest={suggest}
            visitCounts={vCounts}
            onImport={importRows}
            onClose={close}
          />
        )}
        {dialog?.kind === "delete" && (
          <ConfirmModal
            key="delete"
            danger
            title="Delete this entry?"
            message={
              <>
                <b>{dialog.vehicle.jumper_no}</b> will be removed from CFX
                {dialog.vehicle.status === "passed" ? " and its e-certificate will no longer be valid" : ""}. A copy is kept in
                the Admin Panel recycle bin, so it can be restored.
              </>
            }
            confirmLabel="Delete"
            onConfirm={async () => {
              await removeOne(dialog.vehicle);
              dialog.after?.();
            }}
            onClose={close}
          />
        )}
        {dialog?.kind === "unverify" && (
          <ConfirmModal
            key="verify-off"
            danger
            title="Undo approval?"
            message={
              <>
                Unverify <b>{dialog.vehicle.jumper_no}</b>. Its certificate ({dialog.vehicle.certificate_no}) is withdrawn and the
                record returns to Pending.
              </>
            }
            confirmLabel="Undo approval"
            onConfirm={() => setVerified(dialog.vehicle, false)}
            onClose={close}
          />
        )}
        {dialog?.kind === "sendBack" && (
          <ConfirmModal
            key="send-back"
            title="Send back to Working?"
            message={
              <>
                <b>{dialog.vehicle.jumper_no}</b> returns to <b>Working</b> so it can be edited. Request verification again when it
                is ready.
              </>
            }
            confirmLabel="Send back"
            onConfirm={() => sendBackOne(dialog.vehicle)}
            onClose={close}
          />
        )}
        {bulk?.action === "deleteAll" && (
          <ConfirmModal
            key="delete-all"
            danger
            requireText="DELETE"
            title={`Delete all ${n} records?`}
            message={
              <>
                Every record currently listed in <b>{bulk.listLabel}</b>
                {bulk.filtered ? <> (matching your search / filters)</> : null} will be removed from CFX. Copies are kept in the
                Admin Panel recycle bin.
              </>
            }
            confirmLabel={`Delete ${n}`}
            onConfirm={() => runBulk("deleteAll", bulk.ids)}
            onClose={close}
          />
        )}
        {bulk?.action === "approveAll" && (
          <ConfirmModal
            key="approve-all"
            title={`Approve all ${n} records?`}
            message={
              <>
                Every record currently listed in <b>Pending</b>
                {bulk.filtered ? <> (matching your search / filters)</> : null} will be approved and moved to Verified, and a
                certificate number is issued for each.
              </>
            }
            confirmLabel={`Approve ${n}`}
            onConfirm={() => runBulk("approveAll", bulk.ids)}
            onClose={close}
          />
        )}
        {bulk?.action === "sendBackAll" && (
          <ConfirmModal
            key="send-back-all"
            title={`Send all ${n} back to Working?`}
            message={
              <>
                Every record currently listed in <b>Pending</b>
                {bulk.filtered ? <> (matching your search / filters)</> : null} returns to Working for correction.
              </>
            }
            confirmLabel={`Send back ${n}`}
            onConfirm={() => runBulk("sendBackAll", bulk.ids)}
            onClose={close}
          />
        )}
        {bulk?.action === "sendAll" && (
          <ConfirmModal
            key="send-all"
            title="Request verification for all?"
            message={
              <>
                Every entry currently listed in <b>Working</b>
                {bulk.filtered ? <> (matching your search / filters)</> : null} moves to Pending for the inspector. You will no
                longer be able to edit them.
              </>
            }
            confirmLabel="Request all"
            onConfirm={() => runBulk("sendAll", bulk.ids)}
            onClose={close}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className={`fixed bottom-4 right-4 z-[80] max-w-sm rounded-md px-4 py-2.5 text-sm font-medium text-white shadow-lg ${
              toast.kind === "ok" ? "bg-indigo-700" : "bg-rose-600"
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </Ctx.Provider>
  );
}
