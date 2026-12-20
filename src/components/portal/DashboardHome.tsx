"use client";

import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  CalendarPlus,
  ClipboardList,
  FolderArchive,
  Inbox,
  PackageCheck,
  Plus,
  Send,
  Truck,
} from "lucide-react";
import AnimatedNumber from "../AnimatedNumber";
import { todayIso, usePortal } from "./PortalProvider";
import { STATUS_LABEL, type Vehicle, type VehicleStatus } from "@/types/database";

const PILL: Record<VehicleStatus, string> = {
  draft: "bg-sky-100 text-sky-700",
  pending: "bg-amber-100 text-amber-700",
  passed: "bg-emerald-100 text-emerald-700",
};

const fmt = (n: number) => n.toLocaleString("en-US");

/** Card shell shared by every dashboard section. */
function Section({
  title,
  hint,
  href,
  hrefLabel,
  children,
  className = "",
}: {
  title: string;
  hint?: string;
  href?: string;
  hrefLabel?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex min-h-0 flex-col rounded-lg border border-slate-200 bg-white ${className}`}>
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900">{title}</h2>
          {hint && <p className="truncate text-[11px] text-slate-500">{hint}</p>}
        </div>
        {href && (
          <Link
            href={href}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
          >
            {hrefLabel ?? "View all"} <ArrowRight className="h-3 w-3" />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

function RecordList({ rows, empty }: { rows: Vehicle[]; empty: string }) {
  if (rows.length === 0) {
    return (
      <div className="grid flex-1 place-items-center px-4 py-10 text-center">
        <div>
          <Inbox className="mx-auto h-7 w-7 text-slate-300" />
          <p className="mt-2 text-[13px] text-slate-500">{empty}</p>
        </div>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((v) => (
        <li key={v.id}>
          <Link
            href={`/records/${v.id}`}
            className="flex items-center gap-3 px-4 py-2.5 hover:bg-indigo-50/60 focus-visible:bg-indigo-50/60"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[13px] font-semibold text-slate-900">{v.jumper_no}</p>
              <p className="truncate text-[11px] text-slate-500">
                {[v.district, v.traffic_station].filter(Boolean).join(" · ") || "No district / station"}
                {v.visit_no > 1 ? ` · Visit ${v.visit_no}` : ""}
              </p>
            </div>
            <span className="hidden font-mono text-[11px] tabular-nums text-slate-500 sm:block">{v.date_of_entry}</span>
            <span className={`badge ${PILL[v.status]}`}>{STATUS_LABEL[v.status]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Dashboard: every number comes from the live record list; cards are real links into the list pages. */
export default function DashboardHome() {
  const { counts, verifier, profile, vehicles, displayName } = usePortal();
  const today = todayIso();

  const stats = [
    { label: "Total Records", value: counts.total, Icon: FolderArchive, tone: "bg-slate-100 text-slate-600", href: "/daily-files", hint: "Open Daily Files" },
    { label: "Working", value: counts.draft, Icon: ClipboardList, tone: "bg-sky-100 text-sky-700", href: "/working", hint: "Open Working" },
    { label: "Pending", value: counts.pending, Icon: Truck, tone: "bg-amber-100 text-amber-700", href: "/pending", hint: "Open Pending" },
    { label: "Verified", value: counts.passed, Icon: BadgeCheck, tone: "bg-emerald-100 text-emerald-700", href: "/verified", hint: "Open Verified" },
    { label: "Added Today", value: counts.today, Icon: CalendarPlus, tone: "bg-indigo-100 text-indigo-700", href: `/daily-files?date=${today}`, hint: "Open today's Daily File" },
  ];

  const todayItems = [
    ...(profile.role === "assistant"
      ? [{ label: "Entered by you today", value: counts.mineToday, Icon: ClipboardList, href: `/daily-files?date=${today}` }]
      : []),
    { label: "Entered Today", value: counts.today, Icon: CalendarPlus, href: `/daily-files?date=${today}` },
    { label: "Verified Today", value: counts.verifiedToday, Icon: BadgeCheck, href: "/verified" },
    { label: "Collected Today", value: counts.collectedToday, Icon: PackageCheck, href: "/collection-box" },
    { label: verifier ? "Requests Awaiting Verification" : "Requests with Inspector", value: counts.pending, Icon: Send, href: "/pending" },
  ];

  // Pipeline: share of all records in each stage (real counts only).
  const collected = Math.max(0, counts.passed - counts.awaiting);
  const pipeline = [
    { label: "Working", value: counts.draft, bar: "bg-sky-500", href: "/working" },
    { label: "Pending", value: counts.pending, bar: "bg-amber-500", href: "/pending" },
    { label: "Verified", value: counts.passed, bar: "bg-emerald-600", href: "/verified" },
  ];
  const pct = (n: number) => (counts.total > 0 ? Math.round((n / counts.total) * 100) : 0);

  // vehicles arrive newest-first (order by id desc).
  const recent = vehicles.slice(0, 8);
  const queue = verifier
    ? vehicles.filter((v) => v.status === "pending").slice(0, 8)
    : vehicles.filter((v) => v.status === "draft" && v.created_by === profile.id).slice(0, 8);

  return (
    <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-3 sm:p-6">
      <div className="mx-auto w-full max-w-[1400px] space-y-4">
        {/* welcome strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-slate-900">Welcome back, {displayName}</p>
            <p className="text-xs text-slate-500">
              <span className="capitalize">{profile.role}</span> · {today} ·{" "}
              {counts.pending > 0
                ? `${fmt(counts.pending)} request${counts.pending === 1 ? "" : "s"} ${verifier ? "awaiting verification" : "with the inspector"}`
                : "No requests waiting"}
            </p>
          </div>
          <Link href="/new-entry" className="btn btn-primary">
            <Plus className="h-4 w-4" /> New Entry
          </Link>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {stats.map(({ label, value, Icon, tone, href, hint }) => (
            <Link
              key={label}
              href={href}
              title={hint}
              className="group flex min-h-[84px] w-full cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-left transition duration-150 hover:-translate-y-0.5 hover:border-indigo-500 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:translate-y-0 active:border-indigo-600 active:shadow-sm"
            >
              <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-lg ${tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="font-mono text-2xl font-semibold leading-7 tabular-nums text-slate-900">
                  <AnimatedNumber value={value} />
                </p>
                <p className="truncate text-xs font-medium text-slate-500">{label}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Today + pipeline */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Section title="Today" hint="Daily output and waiting requests" className="lg:col-span-2">
            <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4">
              {todayItems.map(({ label, value, Icon, href }) => (
                <Link
                  key={label}
                  href={href}
                  className="flex flex-col gap-1 bg-white px-4 py-4 hover:bg-indigo-50/60 focus-visible:bg-indigo-50/60"
                >
                  <Icon className="h-4 w-4 text-slate-400" />
                  <span className="font-mono text-xl font-semibold tabular-nums text-slate-900">{fmt(value)}</span>
                  <span className="text-xs leading-snug text-slate-500">{label}</span>
                </Link>
              ))}
            </div>
          </Section>

          <Section title="Workflow Overview" hint={`${fmt(counts.total)} records in the register`}>
            {counts.total === 0 ? (
              <div className="px-4 py-10 text-center text-[13px] text-slate-500">No records yet.</div>
            ) : (
              <div className="space-y-3.5 px-4 py-4">
                <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label="Share of records per stage">
                  {pipeline.map((s) => (
                    <div key={s.label} className={s.bar} style={{ width: `${(s.value / counts.total) * 100}%` }} />
                  ))}
                </div>
                {pipeline.map((s) => (
                  <Link key={s.label} href={s.href} className="flex items-center justify-between gap-3 text-[13px] hover:text-indigo-700">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className={`h-2.5 w-2.5 rounded-sm ${s.bar}`} />
                      {s.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900">
                      {fmt(s.value)} <span className="text-slate-400">· {pct(s.value)}%</span>
                    </span>
                  </Link>
                ))}
                <div className="border-t border-slate-100 pt-3">
                  <Link href="/collection-box" className="flex items-center justify-between gap-3 text-[13px] hover:text-indigo-700">
                    <span className="text-slate-600">Verified, awaiting collection</span>
                    <span className="font-mono tabular-nums text-slate-900">{fmt(counts.awaiting)}</span>
                  </Link>
                  <Link href="/collection-box" className="mt-1.5 flex items-center justify-between gap-3 text-[13px] hover:text-indigo-700">
                    <span className="text-slate-600">Collected</span>
                    <span className="font-mono tabular-nums text-slate-900">{fmt(collected)}</span>
                  </Link>
                </div>
              </div>
            )}
          </Section>
        </div>

        {/* Recent + queue */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Recent Records" hint="Latest entries in the register" href="/daily-files" hrefLabel="Daily Files">
            <RecordList rows={recent} empty="No records yet. Use New Entry to add the first one." />
          </Section>
          <Section
            title={verifier ? "Awaiting Verification" : "My Working Entries"}
            hint={verifier ? "Oldest requests are listed last" : "Your drafts not yet sent to the inspector"}
            href={verifier ? "/pending" : "/working"}
            hrefLabel={verifier ? "Open Pending" : "Open Working"}
          >
            <RecordList rows={queue} empty={verifier ? "Nothing is waiting for verification." : "You have no entries in Working."} />
          </Section>
        </div>
      </div>
    </div>
  );
}
