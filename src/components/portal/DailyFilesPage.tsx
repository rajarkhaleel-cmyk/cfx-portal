"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import DailyFiles from "../DailyFiles";
import RecordsView from "./RecordsView";
import { todayIso, usePortal } from "./PortalProvider";

/** /daily-files shows the day folders; /daily-files?date=YYYY-MM-DD opens one day as a full table. */
export default function DailyFilesPage() {
  const date = useSearchParams().get("date");
  const router = useRouter();
  const { vehicles } = usePortal();

  if (!date) {
    return (
      <section className="m-3 flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white sm:m-5">
        <DailyFiles vehicles={vehicles} today={todayIso()} onOpen={(d) => router.push(`/daily-files?date=${d}`)} />
      </section>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-3 mt-3 flex items-center gap-3 text-sm sm:mx-5 sm:mt-5">
        <Link href="/daily-files" className="btn btn-secondary btn-sm">
          <ArrowLeft className="h-4 w-4" /> All days
        </Link>
        <span className="font-mono font-semibold text-slate-800">{date}</span>
        <span className="text-slate-500">{date === todayIso() ? "Active today" : "Archived"}</span>
      </div>
      <RecordsView tab="daily" date={date} title={`Daily File — ${date}`} />
    </div>
  );
}
