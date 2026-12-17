"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BadgeCheck,
  CheckCheck,
  FolderArchive,
  PackageCheck,
  Send,
  CalendarPlus,
  ClipboardList,
  FileUp,
  LogOut,
  Settings2,
  Menu,
  Plus,
  ShieldCheck,
  Trash2,
  Truck,
  Users,
  X,
  Undo2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  deleteVehicle,
  deleteVehicles,
  collectionUpdate,
  importVehicles,
  moveAll,
  sendForVerification,
  sendBackToWorking,
  setCollectionPerson,
  updateVehicle,
  setVerification,
  type CollectionAction,
  type ImportRow,
} from "@/lib/vehicle-actions";
import { exportRecord, type ExportFormat } from "@/lib/export";
import { suggestionsFor, type SuggestField } from "@/lib/suggestions";
import { visitCounts } from "@/lib/visits";
import { canDelete, canDeleteRow, canEdit, canSend, canVerify, type Profile, type Vehicle, type VehicleInput } from "@/types/database";
import VehicleGrid from "./VehicleGrid";
import EntryModal from "./EntryModal";
import BatchEntryModal from "./BatchEntryModal";
import ImportModal from "./ImportModal";
import ConfirmModal from "./ConfirmModal";
import DailyFiles from "./DailyFiles";
import ExportDialog from "./ExportDialog";
import AnimatedNumber from "./AnimatedNumber";
import ThemeSwitcher from "./ThemeSwitcher";
import { buildColumns, buildCollectionColumns, type TabKey } from "./columns";
import CollectModal from "./CollectModal";
import RequestCollectionModal from "./RequestCollectionModal";

interface Props {
  profile: Profile;
  initialVehicles: Vehicle[];
}

const TAB_LABELS: Record<TabKey, string> = {
  draft: "Working",
  pending: "Pending",
  passed: "Verified",
  collection: "Collection Box",
  daily: "Daily Files",
};

const EMPTY_TEXT: Record<TabKey, string> = {
  draft: "Nothing in Working. Add a new entry or import a file.",
  pending: "Nothing is pending verification.",
  passed: "No records have been verified yet.",
  collection: "No verified records in this box state yet.",
  daily: "No records for this day.",
};

const TAB_ICON: Record<TabKey, typeof Truck> = {
  draft: ClipboardList,
  pending: Truck,
  passed: BadgeCheck,
  collection: PackageCheck,
  daily: FolderArchive,
};

type Dialog =
  | { kind: "new" }
  | { kind: "edit"; vehicle: Vehicle }
  | { kind: "delete"; vehicle: Vehicle }
  | { kind: "verify"; vehicle: Vehicle; to: boolean }
  | { kind: "import" }
  | { kind: "collect"; vehicles: Vehicle[] }
  | { kind: "deleteAll" }
  | { kind: "approveAll" }
  | { kind: "sendBack"; vehicle: Vehicle }
  | { kind: "sendBackAll" }
  | { kind: "sendAll" }
  | { kind: "requestCollection"; vehicle: Vehicle }
  | null;

const todayIso = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

/** Calendar day (Karachi) of a timestamp, YYYY-MM-DD */
const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" });

export default function Dashboard({ profile, initialVehicles }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const verifier = canVerify(profile.role);
  const displayName = profile.full_name || profile.email || "User";

  const [vehicles, setVehicles] = useState<Vehicle[]>(initialVehicles);
  const [tab, setTab] = useState<TabKey>(profile.role === "assistant" ? "draft" : "pending");
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [search, setSearch] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [collFilter, setCollFilter] = useState<"all" | "empty" | "in_box" | "collected">("all");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** One handler for the sidebar, the tab bar and the KPI cards, so filtering always stays consistent. */
  const goTab = (t: TabKey, date: string | null = null) => {
    setTab(t);
    setActiveDate(date);
    setDrawer(false);
  };

  const flash = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase
      .from("vehicles")
      .select("*")
      .order("id", { ascending: false });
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

  const upsertLocal = (v: Vehicle) =>
    setVehicles((prev) =>
      prev.some((p) => p.id === v.id) ? prev.map((p) => (p.id === v.id ? v : p)) : [v, ...prev]
    );

  // ---- handlers -------------------------------------------------------
  /** Assistants log into the working queue; inspectors / admins may enter straight into the verification queue. */
  const entryStage = verifier ? "pending" : "draft";

  const handleEdit = async (id: number, input: VehicleInput) => {
    try {
      upsertLocal(await updateVehicle(supabase, id, input));
      flash("ok", "Entry updated.");
    } catch (err) {
      await refresh();
      throw err;
    }
  };

  const handleSetPerson = async (v: Vehicle, name: string) => {
    try {
      upsertLocal(await setCollectionPerson(supabase, v.id, name));
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "Could not save Collection Person.");
    }
  };

  const handleDelete = async (v: Vehicle) => {
    try {
      await deleteVehicle(supabase, v.id);
      setVehicles((prev) => prev.filter((p) => p.id !== v.id));
      flash("ok", `${v.jumper_no} deleted.`);
    } catch (err) {
      await refresh();
      throw err;
    }
  };

  const handleDeleteAll = async () => {
    const ids = rows.map((r) => r.id);
    try {
      const n = await deleteVehicles(supabase, ids);
      setVehicles((prev) => prev.filter((p) => !ids.includes(p.id)));
      flash("ok", `${n} record(s) deleted.`);
    } catch (err) {
      await refresh();
      throw err;
    }
  };

  const handleSetVerified = async (v: Vehicle, verified: boolean) => {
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

  const handleSend = async (v: Vehicle) => {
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
  const startRequest = (v: Vehicle) => {
    if ((v.collected_by_name ?? "").trim()) void handleSend(v);
    else setDialog({ kind: "requestCollection", vehicle: v });
  };

  /** Save the Collection (when given), then request verification. Throws so the dialog can show the error. */
  const handleRequestWithCollection = async (v: Vehicle, collection: string) => {
    let current = v;
    if (collection && collection !== (v.collected_by_name ?? "")) {
      current = await setCollectionPerson(supabase, v.id, collection);
      upsertLocal(current);
    }
    try {
      upsertLocal(await sendForVerification(supabase, v.id));
    } catch (err) {
      await refresh();
      throw err;
    }
    flash("ok", `Verification requested for ${v.jumper_no}. It is now in Pending.`);
  };

  const handleSendAll = async () => {
    const ids = rows.filter((r) => r.status === "draft" && canSend(r, profile.id, profile.role)).map((r) => r.id);
    const moved = await moveAll(supabase, ids, "draft", "pending");
    moved.forEach(upsertLocal);
    flash("ok", `${moved.length} entr${moved.length === 1 ? "y" : "ies"}: verification requested. Now in Pending.`);
  };

  const handleSendBack = async (v: Vehicle) => {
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

  const handleSendBackAll = async () => {
    const ids = rows.filter((r) => r.status === "pending").map((r) => r.id);
    const moved = await moveAll(supabase, ids, "pending", "draft");
    moved.forEach(upsertLocal);
    flash("ok", `${moved.length} record${moved.length === 1 ? "" : "s"} sent back to Working.`);
  };

  const handleApproveAll = async () => {
    const ids = rows.filter((r) => r.status === "pending").map((r) => r.id);
    const moved = await moveAll(supabase, ids, "pending", "passed");
    moved.forEach(upsertLocal);
    flash("ok", `Approved ${moved.length} record${moved.length === 1 ? "" : "s"}. Certificates issued.`);
  };

  /** New Entry grid: every filled row is inserted in one batch. */
  const handleBatchAdd = async (rows: ImportRow[]) => {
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
      setTab(entryStage);
      setActiveDate(null);
    }
    return res;
  };

  /** Collection box steps (place / collect / undo) for one or many verified records. */
  const handleCollection = async (vs: Vehicle[], action: CollectionAction, collector?: string) => {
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
      await handleCollection([v], action);
    } catch (err) {
      await refresh();
      flash("err", err instanceof Error ? err.message : "Could not update the collection box");
    } finally {
      setBusyId(null);
    }
  };

  const handleImport = async (rows: ImportRow[]) => {
    const res = await importVehicles(supabase, rows, entryStage);
    res.inserted.forEach(upsertLocal);
    if (res.inserted.length > 0) {
      flash(
        "ok",
        `Imported ${res.inserted.length} record(s) into ${entryStage === "draft" ? "Working" : "Pending"}.`
      );
      setTab(entryStage);
      setActiveDate(null);
    }
    return res;
  };

  const handleExportRecord = async (v: Vehicle, format: ExportFormat) => {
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

  // ---- derived data ---------------------------------------------------
  const counts = useMemo(() => {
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

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter(
      (v) =>
        (tab === "daily"
          ? v.date_of_entry === activeDate
          : tab === "collection"
            ? v.status === "passed" && (collFilter === "all" || v.collection_status === collFilter)
            : v.status === tab) &&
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
  }, [vehicles, tab, search, activeDate, collFilter]);

  const vCounts = useMemo(() => visitCounts(vehicles), [vehicles]);
  const countFor = (t: TabKey) =>
    t === "draft"
      ? counts.draft
      : t === "pending"
        ? counts.pending
        : t === "passed"
          ? counts.passed
          : t === "collection"
            ? counts.awaiting
            : counts.total;

  const suggest = useMemo(() => {
    const fields: SuggestField[] = [
      "registration_no",
      "document_status",
      "district",
      "traffic_station",
      "collected_by_or_operator_name",
      "collected_by_name",
    ];
    return Object.fromEntries(fields.map((f) => [f, suggestionsFor(vehicles, f)])) as Record<
      SuggestField,
      string[]
    >;
  }, [vehicles]);

  const columns = useMemo(
    () =>
      tab === "collection"
        ? buildCollectionColumns({
            busyId,
            canUndo: verifier,
            onPlace: (v) => void runCollection(v, "place"),
            onCollect: (v) => setDialog({ kind: "collect", vehicles: [v] }),
            onReturn: (v) => void runCollection(v, "return_to_box"),
            onReset: (v) => void runCollection(v, "reset"),
            onSetPerson: handleSetPerson,
            personSuggestions: suggest.collected_by_name,
          })
        : buildColumns(tab, {
        canEdit: (v) => canEdit(v, profile.id, profile.role),
        canDelete: (v) => canDeleteRow(v, profile.id, profile.role),
        canVerify: verifier,
        canSend: (v) => canSend(v, profile.id, profile.role),
        busyId,
        onSend: (v) => startRequest(v),
        onApprove: (v) => void handleSetVerified(v, true),
        onUnverify: (v) => setDialog({ kind: "verify", vehicle: v, to: false }),
        onSendBack: (v) => setDialog({ kind: "sendBack", vehicle: v }),
        onEdit: (v) => setDialog({ kind: "edit", vehicle: v }),
        onDelete: (v) => setDialog({ kind: "delete", vehicle: v }),
        onExport: handleExportRecord,
        onSetPerson: handleSetPerson,
        personSuggestions: suggest.collected_by_name,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tab, verifier, busyId, profile.id, profile.role, suggest]
  );

  const today = todayIso();
  const stats: {
    label: string;
    value: number;
    Icon: typeof Truck;
    tone: string;
    hint: string;
    active: boolean;
    go: () => void;
  }[] = [
    {
      label: "Total records",
      value: counts.total,
      Icon: FolderArchive,
      tone: "bg-slate-100 text-slate-600",
      hint: "Open Daily Files",
      active: tab === "daily" && !activeDate,
      go: () => goTab("daily"),
    },
    {
      label: "Working",
      value: counts.draft,
      Icon: ClipboardList,
      tone: "bg-slate-100 text-slate-600",
      hint: "Open Working",
      active: tab === "draft",
      go: () => goTab("draft"),
    },
    {
      label: "Pending",
      value: counts.pending,
      Icon: Truck,
      tone: "bg-amber-100 text-amber-700",
      hint: "Open Pending",
      active: tab === "pending",
      go: () => goTab("pending"),
    },
    {
      label: "Verified",
      value: counts.passed,
      Icon: BadgeCheck,
      tone: "bg-emerald-100 text-emerald-700",
      hint: "Open Verified",
      active: tab === "passed",
      go: () => goTab("passed"),
    },
    {
      label: "Added today",
      value: counts.today,
      Icon: CalendarPlus,
      tone: "bg-slate-100 text-slate-600",
      hint: "Open today's Daily File",
      active: tab === "daily" && activeDate === today,
      go: () => goTab("daily", today),
    },
  ];

  /** Today's output and the verification requests waiting, for every role. */
  const todayItems: { label: string; value: number; Icon: typeof Truck; go: () => void; hint: string }[] = [
    ...(profile.role === "assistant"
      ? [{ label: "Entered by you today", value: counts.mineToday, Icon: ClipboardList, go: () => goTab("daily", today), hint: "Open today's Daily File" }]
      : []),
    { label: "Entered today", value: counts.today, Icon: CalendarPlus, go: () => goTab("daily", today), hint: "Open today's Daily File" },
    { label: "Verified today", value: counts.verifiedToday, Icon: BadgeCheck, go: () => goTab("passed"), hint: "Open Verified" },
    { label: "Collected today", value: counts.collectedToday, Icon: PackageCheck, go: () => goTab("collection"), hint: "Open Collection Box" },
    {
      label: verifier ? "Requests awaiting verification" : "Requests with inspector",
      value: counts.pending,
      Icon: Send,
      go: () => goTab("pending"),
      hint: "Open Pending",
    },
  ];

  const nav = (
    <div className="flex h-full flex-col">
      <div className="side-border flex items-center gap-3 border-b px-4 py-4">
        <div className="grid h-9 w-9 place-items-center rounded-md bg-indigo-600">
          <ShieldCheck className="h-[18px] w-[18px] text-white" />
        </div>
        <div>
          <p className="text-[15px] font-semibold leading-tight tracking-wide">CFX</p>
          <p className="side-muted text-[11px]">Document verification portal</p>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3" aria-label="Sections">
        {(Object.keys(TAB_LABELS) as TabKey[]).map((t) => {
          const active = tab === t;
          return (
            <button
              key={t}
              onClick={() => goTab(t)}
              aria-current={active ? "page" : undefined}
              className="side-link"
            >
              <span className="flex items-center gap-2.5">
                {(() => {
                  const Icon = TAB_ICON[t];
                  return <Icon className="h-4 w-4 shrink-0" />;
                })()}
                {TAB_LABELS[t]}
              </span>
              <span className="side-count">{countFor(t)}</span>
            </button>
          );
        })}

        {profile.role === "admin" && (
          <Link
            href="/admin"
            className="side-link" style={{ justifyContent: "flex-start" }}
          >
            <Settings2 className="h-4 w-4" /> Admin Panel
          </Link>
        )}

        {profile.role === "inspector" && (
          <Link
            href="/team"
            className="side-link" style={{ justifyContent: "flex-start" }}
          >
            <Users className="h-4 w-4" /> My Team
          </Link>
        )}

        <div className="pt-3">
          <button
            onClick={() => {
              setDialog({ kind: "new" });
              setDrawer(false);
            }}
            className="btn btn-primary w-full bg-indigo-500 py-2 hover:bg-indigo-400 active:bg-indigo-600"
          >
            <Plus className="h-4 w-4" /> New Entry
          </button>
        </div>
      </nav>

      <div className="side-border border-t p-3">
        <p className="truncate text-[13px] font-medium">{displayName}</p>
        <p className="side-muted mt-0.5 text-xs capitalize">{profile.role}</p>
        <ThemeSwitcher variant="labelled" onSide className="mt-2.5 w-full [&>button]:flex-1" />
        <button onClick={signOut} className="side-btn mt-2">
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="side-surface side-border hidden w-60 shrink-0 border-r lg:block">
        {nav}
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawer && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDrawer(false)}
            />
            <motion.aside
              className="side-surface fixed inset-y-0 left-0 z-50 w-64 lg:hidden"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
            >
              <button
                onClick={() => setDrawer(false)}
                aria-label="Close menu"
                className="side-muted absolute right-3 top-3.5 rounded-md p-1.5 hover:bg-white/10 active:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
              {nav}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setDrawer(true)}
              aria-label="Open menu"
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 active:bg-slate-200 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900">
                CFX · {TAB_LABELS[tab]}{tab === "daily" && activeDate ? ` · ${activeDate}` : ""}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                Welcome back, {displayName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            <button onClick={() => setDialog({ kind: "new" })} className="btn btn-primary">
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">New Entry</span>
            </button>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 sm:p-5">
          {/* Statistics: each card is a button that opens its tab (same handler as the sidebar and tab bar) */}
          <div className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {stats.map(({ label, value, Icon, tone, hint, active, go }) => (
              <button
                key={label}
                type="button"
                onClick={go}
                aria-pressed={active}
                title={hint}
                className={`flex h-[68px] w-full cursor-pointer items-center gap-3 rounded-lg border bg-white px-3.5 text-left transition-shadow hover:shadow-md active:shadow-sm ${
                  active
                    ? "border-indigo-600 ring-1 ring-indigo-600"
                    : "border-slate-200 hover:border-indigo-400"
                }`}
              >
                <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-md ${tone}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-semibold leading-6 tabular-nums text-slate-900">
                    <AnimatedNumber value={value} />
                  </p>
                  <p className="truncate text-xs font-medium text-slate-500">{label}</p>
                </div>
              </button>
            ))}
          </div>

          {/* Daily work and incoming requests */}
          <div
            className="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5"
            aria-label="Today's work and requests"
          >
            <span className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Today</span>
            {todayItems.map(({ label, value, Icon, go, hint }) => (
              <button
                key={label}
                type="button"
                onClick={go}
                title={hint}
                className="inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-[13px] text-slate-600 hover:bg-slate-100 active:bg-slate-200"
              >
                <Icon className="h-3.5 w-3.5 text-slate-400" />
                <span className="font-semibold tabular-nums text-slate-900">{value.toLocaleString("en-US")}</span>
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Tabs + grid */}
          <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex gap-0.5 overflow-x-auto border-b border-slate-200 bg-white px-2 pt-1.5" role="tablist">
              {(Object.keys(TAB_LABELS) as TabKey[]).map((t) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => goTab(t)}
                  className={`relative whitespace-nowrap rounded-t-md px-3.5 py-2 text-[13px] font-medium ${
                    tab === t
                      ? "text-indigo-700"
                      : "text-slate-500 hover:bg-slate-50 hover:text-slate-800 active:bg-slate-100"
                  }`}
                >
                  {TAB_LABELS[t]}
                  <span
                    className={`ml-1.5 rounded px-1.5 py-0.5 text-[11px] tabular-nums ${
                      tab === t ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {countFor(t)}
                  </span>
                  {tab === t && <span className="absolute inset-x-1.5 -bottom-px h-0.5 bg-indigo-600" />}
                </button>
              ))}
            </div>

            {tab === "daily" && !activeDate ? (
              <DailyFiles vehicles={vehicles} today={todayIso()} onOpen={setActiveDate} />
            ) : (
              <>
                {tab === "daily" && activeDate && (
                  <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2 text-sm">
                    <button
                      type="button"
                      onClick={() => setActiveDate(null)}
                      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-indigo-700 hover:bg-indigo-50 active:bg-indigo-100"
                    >
                      <ArrowLeft className="h-4 w-4" /> All days
                    </button>
                    <span className="font-mono font-semibold text-slate-800">{activeDate}</span>
                    <span className="text-slate-500">{activeDate === todayIso() ? "Active today" : "Archived"}</span>
                  </div>
                )}
            {tab === "collection" && (
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-2 text-sm">
                {(
                  [
                    ["all", "All verified", vehicles.filter((v) => v.status === "passed").length],
                    ["empty", "Empty Box / Empty File", vehicles.filter((v) => v.status === "passed" && v.collection_status === "empty").length],
                    ["in_box", "In Collection Box", vehicles.filter((v) => v.status === "passed" && v.collection_status === "in_box").length],
                    ["collected", "Collected (Out of Box)", vehicles.filter((v) => v.status === "passed" && v.collection_status === "collected").length],
                  ] as const
                ).map(([key, label, n]) => (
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
                    {label} <span className="opacity-70">({n})</span>
                  </button>
                ))}
                <span className="ml-auto text-xs text-slate-500">
                  Verified records move: Empty Box → In Collection Box → Collected (Out of Box).
                </span>
              </div>
            )}
            <VehicleGrid
              key={`${tab}-${activeDate ?? ""}`}
              data={rows}
              columns={columns}
              emptyText={EMPTY_TEXT[tab]}
              search={search}
              onSearchChange={setSearch}
              actions={
                <>
                  {tab === "collection" && (
                    <>
                      <button
                        type="button"
                        disabled={!rows.some((r) => r.collection_status === "empty")}
                        onClick={() =>
                          void handleCollection(rows.filter((r) => r.collection_status === "empty"), "place").catch((e) =>
                            flash("err", e instanceof Error ? e.message : "Could not place in box")
                          )
                        }
                        className="btn btn-primary"
                      >
                        <span className="hidden sm:inline">Place all empty in box</span>
                        <span className="sm:hidden">Place all</span>
                      </button>
                      <button
                        type="button"
                        disabled={!rows.some((r) => r.collection_status !== "collected")}
                        onClick={() =>
                          setDialog({ kind: "collect", vehicles: rows.filter((r) => r.collection_status !== "collected") })
                        }
                        className="btn btn-primary"
                      >
                        <PackageCheck className="h-4 w-4" />
                        <span className="hidden sm:inline">Collect all shown</span>
                      </button>
                    </>
                  )}
                  {tab === "draft" && rows.some((r) => canSend(r, profile.id, profile.role)) && (
                    <button
                      type="button"
                      onClick={() => setDialog({ kind: "sendAll" })}
                      className="btn btn-primary"
                    >
                      <Send className="h-4 w-4" />
                      <span className="hidden sm:inline">Request verification for all</span>
                    </button>
                  )}
                  {tab === "pending" && verifier && (
                    <button
                      type="button"
                      disabled={rows.length === 0}
                      onClick={() => setDialog({ kind: "sendBackAll" })}
                      className="btn btn-pending"
                    >
                      <Undo2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Send all back</span>
                    </button>
                  )}
                  {tab === "pending" && verifier && (
                    <button
                      type="button"
                      disabled={rows.length === 0}
                      onClick={() => setDialog({ kind: "approveAll" })}
                      className="btn btn-primary"
                    >
                      <CheckCheck className="h-4 w-4" />
                      <span className="hidden sm:inline">Approve all ({rows.length})</span>
                    </button>
                  )}
                  {tab !== "collection" && (
                  <button
                    type="button"
                    onClick={() => setDialog({ kind: "import" })}
                    className="btn btn-secondary"
                  >
                    <FileUp className="h-4 w-4" />
                    <span className="hidden sm:inline">Import Excel</span>
                  </button>
                  )}
                  {tab !== "collection" && canDelete(profile.role) && (
                    <button
                      type="button"
                      data-variant="danger"
                      disabled={rows.length === 0}
                      onClick={() => setDialog({ kind: "deleteAll" })}
                      className="btn btn-secondary"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Delete all ({rows.length})</span>
                    </button>
                  )}
                  <ExportDialog vehicles={vehicles} supabase={supabase} canSchedule={verifier} onNotify={flash} />
                </>
              }
            />
              </>
            )}
          </section>
        </main>
      </div>

      <AnimatePresence>
        {dialog?.kind === "new" && (
          <BatchEntryModal
            key="new"
            defaultName=""
            suggest={suggest}
            visitCounts={vCounts}
            onSave={handleBatchAdd}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "edit" && (
          <EntryModal
            key="edit"
            mode="edit"
            initial={dialog.vehicle}
            defaultName=""
            suggest={suggest}
            onSubmit={(input) => handleEdit(dialog.vehicle.id, input)}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "collect" && (
          <CollectModal
            key="collect"
            plates={dialog.vehicles.map((v) => v.jumper_no)}
            suggestions={suggest.collected_by_name}
            onSubmit={(name) => handleCollection(dialog.vehicles, "collect", name)}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "requestCollection" && (
          <RequestCollectionModal
            key="request-collection"
            plate={dialog.vehicle.jumper_no}
            initial={dialog.vehicle.collected_by_name ?? ""}
            suggestions={suggest.collected_by_name}
            onSubmit={(c) => handleRequestWithCollection(dialog.vehicle, c)}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "import" && (
          <ImportModal
            key="import"
            defaultName=""
            suggest={suggest}
            visitCounts={vCounts}
            onImport={handleImport}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "deleteAll" && (
          <ConfirmModal
            key="delete-all"
            danger
            requireText="DELETE"
            title={`Delete all ${rows.length} records?`}
            message={
              <>
                Every record currently listed in <b>{TAB_LABELS[tab]}</b>
                {search.trim() ? <> (matching your search)</> : null} will be removed from CFX
                {tab === "passed" ? " and their e-certificates will no longer be valid" : ""}. Copies are kept in the
                Admin Panel recycle bin.
              </>
            }
            confirmLabel={`Delete ${rows.length}`}
            onConfirm={handleDeleteAll}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "delete" && (
          <ConfirmModal
            key="delete"
            danger
            title="Delete this entry?"
            message={
              <>
                <b>{dialog.vehicle.jumper_no}</b> will be removed
                from CFX{dialog.vehicle.status === "passed" ? " and its e-certificate will no longer be valid" : ""}. A
                copy is kept in the Admin Panel recycle bin, so it can be restored.
              </>
            }
            confirmLabel="Delete"
            onConfirm={() => handleDelete(dialog.vehicle)}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "approveAll" && (
          <ConfirmModal
            key="approve-all"
            title={`Approve all ${rows.length} records?`}
            message={
              <>
                Every record currently listed in <b>Pending</b>
                {search.trim() ? <> (matching your search)</> : null} will be approved and moved to Verified,
                and a certificate number is issued for each.
              </>
            }
            confirmLabel={`Approve ${rows.length}`}
            onConfirm={handleApproveAll}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "sendBack" && (
          <ConfirmModal
            key="send-back"
            title="Send back to Working?"
            message={
              <>
                <b>{dialog.vehicle.jumper_no}</b> returns to <b>Working</b> so it can be edited. Request
                verification again when it is ready.
              </>
            }
            confirmLabel="Send back"
            onConfirm={() => handleSendBack(dialog.vehicle)}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "sendBackAll" && (
          <ConfirmModal
            key="send-back-all"
            title={`Send all ${rows.length} back to Working?`}
            message={
              <>
                Every record currently listed in <b>Pending</b>
                {search.trim() ? <> (matching your search)</> : null} returns to Working for correction.
              </>
            }
            confirmLabel={`Send back ${rows.length}`}
            onConfirm={handleSendBackAll}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "sendAll" && (
          <ConfirmModal
            key="send-all"
            title="Request verification for all?"
            message={
              <>
                Every entry currently listed in <b>Working</b>
                {search.trim() ? <> (matching your search)</> : null} moves to Pending for the inspector. You
                will no longer be able to edit them.
              </>
            }
            confirmLabel="Request all"
            onConfirm={handleSendAll}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog?.kind === "verify" && !dialog.to && (
          <ConfirmModal
            key="verify-off"
            danger
            title="Undo approval?"
            message={
              <>
                Unverify <b>{dialog.vehicle.jumper_no}</b>. Its certificate (
                {dialog.vehicle.certificate_no}) is withdrawn and the record returns to Pending.
              </>
            }
            confirmLabel="Undo approval"
            onConfirm={() => handleSetVerified(dialog.vehicle, false)}
            onClose={() => setDialog(null)}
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
            className={`fixed bottom-4 right-4 z-[60] max-w-sm rounded-md px-4 py-2.5 text-sm font-medium text-white shadow-lg ${
              toast.kind === "ok" ? "bg-indigo-700" : "bg-rose-600"
            }`}
          >
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
