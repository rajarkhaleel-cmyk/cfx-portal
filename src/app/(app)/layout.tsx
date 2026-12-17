import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import NoAccess from "@/components/NoAccess";
import PortalProvider from "@/components/portal/PortalProvider";
import AppShell from "@/components/portal/AppShell";
import type { Profile, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

/** Shared layout: auth + data once; sidebar, header and theme switcher persist across every page. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single<Profile>();
  if (!profile) return <NoAccess email={user.email ?? ""} />;

  // RLS: only signed-in users with a profile can read the register.
  const { data: vehicles } = await supabase.from("vehicles").select("*").order("id", { ascending: false }).returns<Vehicle[]>();

  return (
    <PortalProvider profile={profile} initialVehicles={vehicles ?? []}>
      <AppShell>{children}</AppShell>
    </PortalProvider>
  );
}
