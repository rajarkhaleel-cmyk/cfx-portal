"use client";

import Link from "next/link";
import { BadgeCheck, CalendarPlus, ClipboardList, FolderArchive, PackageCheck, Send, Truck } from "lucide-react";
import AnimatedNumber from "../AnimatedNumber";
import { todayIso, usePortal } from "./PortalProvider";

/** Dashboard: KPI cards are real links into the list pages; the Today strip shows daily output and waiting requests. */
export default function DashboardHome() {
  const { counts, verifier, profile } = usePortal();
  const today = todayIso();

  const stats = [
    { label: "Total records", value: counts.total, Icon: FolderArchive, tone: "bg-slate-100 text-slate-600", href: "/daily-files", hint: "Open Daily Files" },
    { label: "Working", value: counts.draft, Icon: ClipboardList, tone: "bg-sky-100 text-sky-700", href: "/working", hint: "Open Working" },
    { label: "Pending", value: counts.pending, Icon: Truck, tone: "bg-amber-100 text-amber-700", href: "/pending", hint: "Open Pending" },
    { label: "Verified", value: counts.passed, Icon: BadgeCheck, tone: "bg-emerald-100 text-emerald-700", href: "/verified", hint: "Open Verified" },
    { label: "Added today", value: counts.today, Icon: CalendarPlus, tone: "bg-slate-100 text-slate-600", href: `/daily-files?date=${today}`, hint: "Open today's Daily File" },
  ];

  const todayItems = [
    ...(profile.role === "assistant"
      ? [{ label: "Entered by you today", value: counts.mineToday, Icon: ClipboardList, href: `/daily-files?date=${today}` }]
      : []),
    { label: "Entered today", value: counts.today, Icon: CalendarPlus, href: `/daily-files?date=${today}` },
    { label: "Verified today", value: counts.verifiedToday, Icon: BadgeCheck, href: "/verified" },
    { label: "Collected today", value: counts.collectedToday, Icon: PackageCheck, href: "/collection-box" },
    { label: verifier ? "Requests awaiting verification" : "Requests with inspector", value: counts.pending, Icon: Send, href: "/pending" },
  ];

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {stats.map(({ label, value, Icon, tone, href, hint }) => (
          <Link
            key={label}
            href={href}
            title={hint}
            className="group flex h-[76px] w-full cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 text-left transition duration-150 hover:-translate-y-0.5 hover:border-indigo-500 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:translate-y-0 active:border-indigo-600 active:shadow-sm"
          >
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-md ${tone}`}>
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

      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5" aria-label="Today's work and requests">
        <span className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Today</span>
        {todayItems.map(({ label, value, Icon, href }) => (
          <Link
            key={label}
            href={href}
            className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-slate-600 hover:bg-slate-100 active:bg-slate-200"
          >
            <Icon className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono font-semibold tabular-nums text-slate-900">{value.toLocaleString("en-US")}</span>
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
