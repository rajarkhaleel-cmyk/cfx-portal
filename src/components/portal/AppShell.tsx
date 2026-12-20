"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Archive,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  X,
} from "lucide-react";
import Popover, { MenuItem } from "../Popover";
import ThemeSwitcher from "../ThemeSwitcher";
import { usePortal } from "./PortalProvider";

const KEY = "cfx-sidebar";

/** Shape markers for the Records tree: circle / triangle / dot / square / folder */
const Shape = ({ kind, className }: { kind: "circle" | "triangle" | "dot" | "square" | "folder"; className: string }) => {
  if (kind === "triangle")
    return (
      <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${className}`} aria-hidden>
        <path d="M8 2 15 14H1z" fill="currentColor" />
      </svg>
    );
  if (kind === "square") return <span className={`block h-2.5 w-2.5 rounded-[2px] bg-current ${className}`} />;
  if (kind === "dot") return <span className={`block h-2.5 w-2.5 rounded-full bg-current ${className}`} />;
  if (kind === "folder") return <Archive className={`h-3.5 w-3.5 ${className}`} />;
  return <span className={`block h-3 w-3 rounded-full border-2 border-current ${className}`} />;
};

interface Crumb {
  label: string;
  href?: string;
}

interface Meta {
  title: string;
  crumbs: Crumb[];
  count?: number;
}

const initials = (name: string) =>
  name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "U";

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const p = usePortal();
  const { counts } = p;
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [recordsOpen, setRecordsOpen] = useState(true);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(KEY) === "collapsed");
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => setMobile(false), [pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(KEY, c ? "open" : "collapsed");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  const fmt = (n: number) => n.toLocaleString("en-US");
  const records = [
    { href: "/working", label: "Working", count: counts.draft, shape: "circle" as const, tone: "text-sky-400" },
    { href: "/pending", label: "Pending", count: counts.pending, shape: "triangle" as const, tone: "text-amber-400" },
    { href: "/verified", label: "Verified", count: counts.passed, shape: "dot" as const, tone: "text-emerald-400" },
    { href: "/collection-box", label: "Collection Box", count: counts.passed, shape: "square" as const, tone: "text-rose-400" },
    { href: "/daily-files", label: "Daily Files", count: counts.total, shape: "folder" as const, tone: "text-slate-400" },
  ];

  const meta: Meta = (() => {
    const home: Crumb = { label: "CFX Portal", href: "/" };
    const rec = (label: string, href?: string): Crumb[] => [home, { label: "Records" }, { label, href }];
    if (pathname === "/") return { title: "Dashboard", crumbs: [home, { label: "Dashboard" }] };
    if (pathname.startsWith("/working")) return { title: `Working Records (${fmt(counts.draft)})`, crumbs: rec("Working"), count: counts.draft };
    if (pathname.startsWith("/pending")) return { title: `Pending Records (${fmt(counts.pending)})`, crumbs: rec("Pending"), count: counts.pending };
    if (pathname.startsWith("/verified")) return { title: `Verified Records (${fmt(counts.passed)})`, crumbs: rec("Verified"), count: counts.passed };
    if (pathname.startsWith("/collection-box")) return { title: `Collection Box (${fmt(counts.passed)})`, crumbs: rec("Collection Box") };
    if (pathname.startsWith("/daily-files")) return { title: `Daily Files — All Records (${fmt(counts.total)})`, crumbs: rec("Daily Files") };
    if (pathname.startsWith("/new-entry")) return { title: "Add New Entry", crumbs: rec("New Entry") };
    if (pathname.startsWith("/records/")) return { title: "Record Details", crumbs: rec("Record") };
    return { title: "CFX Portal", crumbs: [home] };
  })();

  const active = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/"));
  const modules = [
    { href: "/", label: "CFX Portal", sub: "Vehicle Inspection • Main Portal", Icon: Truck, tone: "bg-emerald-500" },
    ...(p.profile.role === "admin" ? [{ href: "/admin", label: "Admin Panel", sub: "Users, recycle bin, activity", Icon: ShieldCheck, tone: "bg-sky-500" }] : []),
    ...(p.profile.role === "inspector" ? [{ href: "/team", label: "My Team", sub: "Assistants and access", Icon: Users, tone: "bg-amber-500" }] : []),
  ];

  const rail = collapsed && !mobile;

  const NavLink = ({
    href,
    label,
    icon,
    badge,
    dot,
  }: {
    href: string;
    label: string;
    icon: React.ReactNode;
    badge?: string;
    dot?: boolean;
  }) => (
    <Link
      href={href}
      aria-current={active(href) ? "page" : undefined}
      title={rail ? label : undefined}
      className={`side-link relative ${rail ? "!justify-center !px-0" : ""}`}
    >
      <span className="flex items-center gap-2.5">
        <span className="relative grid h-4 w-4 place-items-center">
          {icon}
          {dot && <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[rgb(var(--side-bg))]" />}
        </span>
        {!rail && <span>{label}</span>}
      </span>
      {!rail && badge && <span className="side-count">{badge}</span>}
    </Link>
  );

  const sidebar = (
    <div className="side-surface side-border flex h-full flex-col border-r">
      {/* brand + workspace switcher */}
      <div className={`flex items-center gap-2 px-3 pt-4 ${rail ? "justify-center" : ""}`}>
        <Popover
          align="start"
          trigger={({ toggle: t, props }) => (
            <button
              type="button"
              {...props}
              onClick={t}
              title="Switch module"
              className="side-chip flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-emerald-600 text-white">
                <Truck className="h-4 w-4" />
              </span>
              {!rail && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold leading-tight">CFX Portal</span>
                    <span className="side-muted block truncate text-[11px] leading-tight">Vehicle Inspection • Main Portal</span>
                  </span>
                  <ChevronsUpDown className="side-muted h-3.5 w-3.5 shrink-0" />
                </>
              )}
            </button>
          )}
        >
          {(close) => (
            <div className="min-w-[16rem]">
              <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Modules</p>
              {modules.map((m) => (
                <MenuItem key={m.href} href={m.href} onClick={close}>
                  <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-white ${m.tone}`}>
                    <m.Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{m.label}</span>
                    <span className="block text-[11px] text-slate-500">{m.sub}</span>
                  </span>
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>
      </div>

      <nav className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3 thin-scroll-y" aria-label="Primary">
        <NavLink href="/" label="Dashboard" icon={<LayoutDashboard className="h-4 w-4" />} />
        <NavLink
          href="/pending"
          label="Notifications"
          icon={<Bell className="h-4 w-4" />}
          badge={counts.pending > 0 ? (counts.pending > 99 ? "99+" : String(counts.pending)) : undefined}
          dot={counts.pending > 0}
        />
        <NavLink href="/daily-files" label="Calendar" icon={<CalendarDays className="h-4 w-4" />} />

        <div className="side-border my-3 border-t" />

        {rail ? (
          <>
            {records.map((r) => (
              <NavLink key={r.href} href={r.href} label={`${r.label} (${fmt(r.count)})`} icon={<Shape kind={r.shape} className={r.tone} />} />
            ))}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setRecordsOpen((o) => !o)}
              aria-expanded={recordsOpen}
              className="side-muted flex w-full items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide hover:text-[rgb(var(--side-fg))]"
            >
              Records
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${recordsOpen ? "" : "-rotate-90"}`} />
            </button>
            {recordsOpen &&
              records.map((r) => (
                <NavLink key={r.href} href={r.href} label={r.label} badge={fmt(r.count)} icon={<Shape kind={r.shape} className={r.tone} />} />
              ))}
          </>
        )}
      </nav>

      {/* bottom utility icons */}
      <div className={`side-border flex gap-1 border-t px-3 py-3 ${rail ? "flex-col items-center" : "items-center"}`}>
        <Link href="/daily-files" title="Files" aria-label="Files" className="side-chip relative grid h-9 w-9 place-items-center">
          <Archive className="h-4 w-4" />
          {counts.today > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400" />}
        </Link>
        <Popover
          align="start"
          up
          trigger={({ toggle: t, props }) => (
            <button type="button" {...props} onClick={t} title="Settings" aria-label="Settings" className="side-chip grid h-9 w-9 place-items-center">
              <Settings className="h-4 w-4" />
            </button>
          )}
        >
          {(close) => (
            <div className="min-w-[14rem] p-1">
              <p className="px-1.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Theme</p>
              <ThemeSwitcher variant="labelled" />
              {modules.slice(1).map((m) => (
                <MenuItem key={m.href} href={m.href} onClick={close}>
                  <m.Icon className="h-3.5 w-3.5" /> {m.label}
                </MenuItem>
              ))}
            </div>
          )}
        </Popover>
        {!rail && <span className="flex-1" />}
        {!mobile && (
          <button
            type="button"
            onClick={toggle}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="side-chip grid h-9 w-9 place-items-center"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* desktop sidebar */}
      <aside className={`hidden shrink-0 transition-[width] duration-200 md:block ${collapsed ? "w-[4.25rem]" : "w-64"}`}>{sidebar}</aside>

      {/* mobile drawer */}
      {mobile && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button className="absolute inset-0 bg-black/50" aria-label="Close menu" onClick={() => setMobile(false)} />
          <aside className="relative h-full w-64 max-w-[85vw]">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5 shadow-[0_1px_0_rgb(var(--slate-100))] sm:px-6">
          <button type="button" className="btn btn-secondary !px-2 md:hidden" onClick={() => setMobile((m) => !m)} aria-label="Open menu">
            {mobile ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <div className="min-w-0 flex-1">
            <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[11px] text-slate-500">
              {meta.crumbs.map((c, i) => (
                <span key={`${c.label}-${i}`} className="flex items-center gap-1">
                  {i > 0 && <ChevronRight className="h-3 w-3" />}
                  {c.href && i < meta.crumbs.length - 1 ? (
                    <Link href={c.href} className="rounded hover:text-indigo-700 hover:underline">
                      {c.label}
                    </Link>
                  ) : (
                    <span className={i === meta.crumbs.length - 1 ? "font-medium text-slate-700" : ""}>{c.label}</span>
                  )}
                </span>
              ))}
            </nav>
            <h1 className="truncate text-[17px] font-semibold leading-tight text-slate-900">{meta.title}</h1>
          </div>
          <ThemeSwitcher />
          {pathname !== "/new-entry" && (
            <Link href="/new-entry" className="btn btn-primary !px-3.5 !py-2 shadow-sm" aria-label="New Entry">
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">New Entry</span>
            </Link>
          )}
          <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
            <span
              aria-hidden
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-100 text-[12px] font-semibold text-indigo-700"
            >
              {initials(p.displayName)}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="max-w-[10rem] truncate text-[13px] font-medium text-slate-800">{p.displayName}</div>
              <div className="text-[11px] capitalize text-slate-500">{p.profile.role}</div>
            </div>
            <button type="button" onClick={p.signOut} className="btn btn-secondary !px-2" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
      </div>
    </div>
  );
}
