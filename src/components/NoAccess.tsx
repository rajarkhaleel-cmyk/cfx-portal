"use client";

import ThemeSwitcher from "./ThemeSwitcher";
import { useRouter } from "next/navigation";
import { LogOut, ShieldOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function NoAccess({ email }: { email: string }) {
  const router = useRouter();
  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return (
    <main className="relative grid min-h-screen place-items-center auth-surface p-6">
      <div className="absolute right-4 top-4">
        <ThemeSwitcher onSide />
      </div>
      <div className="max-w-md rounded-lg bg-white p-8 text-center shadow-lg">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-md bg-rose-100">
          <ShieldOff className="h-7 w-7 text-rose-600" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">No access</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          <b>{email}</b> is not authorised to use this system. Accounts are issued by the administrator —
          please contact them to be added.
        </p>
        <button
          onClick={signOut}
          className="btn btn-primary mt-6 px-5 py-2.5"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </main>
  );
}
