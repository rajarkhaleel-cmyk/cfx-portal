import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExportSchedule, Vehicle, VehicleInput } from "@/types/database";
import { normaliseField as normalise } from "./normalise";

export class ActionError extends Error {}

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

function payload(i: VehicleInput) {
  return {
    // "Vehicle No" is the single unique identifier; the legacy plate column mirrors it.
    jumper_no: normalise(i.jumper_no),
    registration_no: normalise(i.jumper_no),
    document_status: clean(i.document_status).replace(/[,;\s]+$/, ""),
    district: clean(i.district) || null,
    traffic_station: clean(i.traffic_station) || null,
    // "Collection Person": optional free text, blank by default; never the logged-in user.
    // (the form field keeps its old key name, the value is stored in collected_by_name)
    collected_by_name: clean(i.collected_by_or_operator_name) || null,
    ...(i.date_of_entry ? { date_of_entry: i.date_of_entry } : {}),
  };
}

function explain(error: { code?: string; message: string }): ActionError {
  if (error.code === "23505") {
    return new ActionError("A unique value already exists (for example the certificate number). Please try again.");
  }
  if (error.code === "42501") {
    return new ActionError("You are not authorised to do this.");
  }
  return new ActionError(error.message);
}

/** Assistants log into the working queue ("draft"); inspectors / admins may enter straight into the verification queue. */
export type EntryStage = "draft" | "pending";

export async function addVehicle(
  supabase: SupabaseClient,
  input: VehicleInput,
  stage: EntryStage = "draft"
): Promise<Vehicle> {
  const { data, error } = await supabase
    .from("vehicles")
    .insert({ ...payload(input), status: stage })
    .select()
    .single();
  if (error) throw explain(error);
  return data as Vehicle;
}

/** Edit a record. RLS decides who may; zero rows back means "not allowed". */
export async function updateVehicle(
  supabase: SupabaseClient,
  id: number,
  input: VehicleInput
): Promise<Vehicle> {
  const { date_of_entry: _ignored, ...rest } = payload(input);
  void _ignored;
  const { data, error } = await supabase.from("vehicles").update(rest).eq("id", id).select();
  if (error) throw explain(error);
  if (!data || data.length === 0) {
    throw new ActionError("You are not authorised to edit this record.");
  }
  return data[0] as Vehicle;
}

/** Any signed-in role: set / clear the Collection Person of a record (blank clears it). */
export async function setCollectionPerson(
  supabase: SupabaseClient,
  id: number,
  name: string
): Promise<Vehicle> {
  const { data, error } = await supabase.rpc("set_collection_person", { p_id: id, p_name: name });
  if (error) throw explain(error);
  const row = (data as Vehicle[] | null)?.[0];
  if (!row) throw new ActionError("Could not update Collection Person.");
  return row;
}

export async function deleteVehicle(supabase: SupabaseClient, id: number): Promise<void> {
  const { data, error } = await supabase.from("vehicles").delete().eq("id", id).select("id");
  if (error) throw explain(error);
  if (!data || data.length === 0) {
    throw new ActionError("You are not authorised to delete this record.");
  }
}

/** Admin / inspector: delete many records (each is archived in the recycle bin by a DB trigger). */
export async function deleteVehicles(supabase: SupabaseClient, ids: number[]): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("vehicles")
      .delete()
      .in("id", ids.slice(i, i + 200))
      .select("id");
    if (error) throw explain(error);
    deleted += data?.length ?? 0;
  }
  if (ids.length > 0 && deleted === 0) {
    throw new ActionError("You are not authorised to delete these records.");
  }
  return deleted;
}

/**
 * Inspector / admin: turn verification on or off.
 * Certificate number, verifier and timestamp are set (or cleared) by a DB trigger.
 */
export async function setVerification(
  supabase: SupabaseClient,
  id: number,
  verified: boolean
): Promise<Vehicle> {
  const { data, error } = await supabase
    .from("vehicles")
    .update({ status: verified ? "passed" : "pending" })
    .eq("id", id)
    .eq("status", verified ? "pending" : "passed")
    .select();
  if (error) throw explain(error);
  if (!data || data.length === 0) {
    throw new ActionError("Could not change verification: it already changed, or you lack permission.");
  }
  return data[0] as Vehicle;
}

/** Move a working-queue entry into the inspector verification queue. */
export async function sendForVerification(supabase: SupabaseClient, id: number): Promise<Vehicle> {
  const { data, error } = await supabase
    .from("vehicles")
    .update({ status: "pending" })
    .eq("id", id)
    .eq("status", "draft")
    .select();
  if (error) throw explain(error);
  if (!data || data.length === 0) {
    throw new ActionError("Could not request verification: this entry already moved, or it is not yours.");
  }
  return data[0] as Vehicle;
}

/** Inspector / admin: undo a verification request, sending a Pending record back to Working so it can be corrected. */
export async function sendBackToWorking(supabase: SupabaseClient, id: number): Promise<Vehicle> {
  const { data, error } = await supabase
    .from("vehicles")
    .update({ status: "draft" })
    .eq("id", id)
    .eq("status", "pending")
    .select();
  if (error) throw explain(error);
  if (!data || data.length === 0) {
    throw new ActionError("Could not send back: this record already moved, or you lack permission.");
  }
  return data[0] as Vehicle;
}

/** Bulk status move (Send all / Approve all / Send all back). Returns the updated rows. */
export async function moveAll(
  supabase: SupabaseClient,
  ids: number[],
  from: "draft" | "pending",
  to: "draft" | "pending" | "passed"
): Promise<Vehicle[]> {
  const out: Vehicle[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from("vehicles")
      .update({ status: to })
      .in("id", ids.slice(i, i + 100))
      .eq("status", from)
      .select();
    if (error) throw explain(error);
    out.push(...((data ?? []) as Vehicle[]));
  }
  return out;
}

export interface ImportRow extends VehicleInput {
  /** Row number in the uploaded file, used for error reporting */
  line: number;
}

export interface ImportResult {
  inserted: Vehicle[];
  failed: { line: number; message: string }[];
}

/** Bulk insert into the working queue; falls back to row-by-row if a chunk is rejected. */
export async function importVehicles(
  supabase: SupabaseClient,
  rows: ImportRow[],
  stage: EntryStage = "draft"
): Promise<ImportResult> {
  const inserted: Vehicle[] = [];
  const failed: ImportResult["failed"] = [];
  const CHUNK = 200;

  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const body = chunk.map((r) => ({ ...payload(r), status: stage }));

    const { data, error } = await supabase.from("vehicles").insert(body).select();
    if (!error) {
      inserted.push(...((data ?? []) as Vehicle[]));
      continue;
    }
    for (let j = 0; j < chunk.length; j++) {
      const { data: one, error: err } = await supabase
        .from("vehicles")
        .insert(body[j])
        .select()
        .single();
      if (err) {
        failed.push({
          line: chunk[j].line,
          message: err.message,
        });
      } else {
        inserted.push(one as Vehicle);
      }
    }
  }
  return { inserted, failed };
}


// ---- collection box --------------------------------------------------------
export type CollectionAction = "place" | "collect" | "return_to_box" | "reset";

/**
 * Collection box steps for verified records (checked again by the database):
 * place (Empty -> In Box), collect (-> Collected, with the collector's name),
 * return_to_box / reset (inspector / admin only).
 */
export async function collectionUpdate(
  supabase: SupabaseClient,
  ids: number[],
  action: CollectionAction,
  collector?: string
): Promise<Vehicle[]> {
  const out: Vehicle[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase.rpc("collection_update", {
      p_ids: ids.slice(i, i + 200),
      p_action: action,
      p_collector: collector ?? null,
    });
    if (error) throw explain(error);
    out.push(...((data ?? []) as Vehicle[]));
  }
  if (ids.length > 0 && out.length === 0) {
    throw new ActionError("Nothing changed: these records are not verified or are already in that state.");
  }
  return out;
}

// ---- export schedules (Schedule Time Table; inspector / admin) --------------
export type NewSchedule = Pick<
  ExportSchedule,
  "name" | "scope" | "preset" | "basis" | "from_date" | "to_date" | "from_time" | "to_time" | "format" | "run_at"
>;

export async function listSchedules(supabase: SupabaseClient): Promise<ExportSchedule[]> {
  const { data, error } = await supabase
    .from("export_schedules")
    .select("*")
    .order("run_at", { ascending: true });
  if (error) throw explain(error);
  return (data ?? []) as ExportSchedule[];
}

export async function createSchedule(supabase: SupabaseClient, input: NewSchedule): Promise<ExportSchedule> {
  const { data, error } = await supabase.from("export_schedules").insert(input).select().single();
  if (error) throw explain(error);
  return data as ExportSchedule;
}

export async function setScheduleStatus(
  supabase: SupabaseClient,
  id: number,
  status: ExportSchedule["status"],
  ran = false
): Promise<ExportSchedule> {
  const { data, error } = await supabase
    .from("export_schedules")
    .update({ status, ...(ran ? { last_run_at: new Date().toISOString() } : {}) })
    .eq("id", id)
    .select()
    .single();
  if (error) throw explain(error);
  return data as ExportSchedule;
}

export async function rescheduleExport(supabase: SupabaseClient, id: number, runAt: string): Promise<ExportSchedule> {
  const { data, error } = await supabase
    .from("export_schedules")
    .update({ run_at: runAt, status: "scheduled" })
    .eq("id", id)
    .select()
    .single();
  if (error) throw explain(error);
  return data as ExportSchedule;
}

export async function deleteSchedule(supabase: SupabaseClient, id: number): Promise<void> {
  const { error } = await supabase.from("export_schedules").delete().eq("id", id);
  if (error) throw explain(error);
}
