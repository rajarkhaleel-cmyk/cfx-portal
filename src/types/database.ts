export type Role = "assistant" | "inspector" | "admin";
/** draft = assistant working queue, pending = inspector verification queue, passed = verified */
export type VehicleStatus = "draft" | "pending" | "passed";

export interface Profile {
  id: string;
  email: string | null;
  username: string;
  full_name: string | null;
  role: Role;
  created_at: string;
}

/** Notebook-format register row. */
export interface Vehicle {
  /** S.No */
  id: number;
  /** Vehicle No: the single unique identifier of a record (legacy column name) */
  jumper_no: string;
  /** Vehicle No */
  registration_no: string;
  /** Documents Original Submitted – free text, e.g. "CNIC, Original Registration Book" */
  document_status: string;
  /** Date of entry (YYYY-MM-DD, auto-captured) */
  date_of_entry: string;
  district: string | null;
  traffic_station: string | null;
  /** Legacy column, no longer used (always blank). Use collected_by_name (Collection Person). */
  collected_by_or_operator_name: string;
  status: VehicleStatus;
  certificate_no: string | null;
  created_by: string | null;
  created_at: string;
  verified_by: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  /** Arrival counter for this Vehicle No: 1 = 1st time, 2 = 2nd time ... (system-managed) */
  visit_no: number;
  /** Collection box: empty (awaiting placement) -> in_box -> collected (out of the box) */
  collection_status: CollectionStatus;
  box_placed_at: string | null;
  box_placed_by_name: string | null;
  /** Who collected the document / certificate after final issuance (free text) */
  collected_by_name: string | null;
  /** Collection Out Date (timestamp) */
  collected_at: string | null;
  collection_recorded_by_name: string | null;
}

export type CollectionStatus = "empty" | "in_box" | "collected";

export const COLLECTION_LABEL: Record<CollectionStatus, string> = {
  empty: "Empty Box / Empty File",
  in_box: "In Collection Box",
  collected: "Collected (Out of Box)",
};

export type ExportScopeKey = "all" | "verified" | "pending" | "collection";
export type ExportPreset = "today" | "tomorrow" | "all" | "from_date" | "date_range";
export type ExportBasis = "entry" | "verified" | "collected";

/** A saved export (Schedule Time Table row). */
export interface ExportSchedule {
  id: number;
  name: string;
  scope: ExportScopeKey;
  preset: ExportPreset;
  basis: ExportBasis;
  from_date: string | null;
  to_date: string | null;
  /** HH:MM:SS */
  from_time: string | null;
  to_time: string | null;
  format: "xlsx" | "docx" | "pdf";
  run_at: string;
  status: "scheduled" | "done" | "cancelled";
  last_run_at: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface VehicleInput {
  jumper_no: string;
  registration_no: string;
  document_status: string;
  district: string;
  traffic_station: string;
  /** Collection Person (optional; stored in collected_by_name) */
  collected_by_or_operator_name: string;
  /** Optional (imports only) – YYYY-MM-DD */
  date_of_entry?: string;
}

export const canVerify = (role: Role | undefined): boolean =>
  role === "inspector" || role === "admin";

/** Edit rule (mirrors RLS): admin and inspectors any record; assistants only their own drafts. */
export function canEdit(v: Vehicle, userId: string, role: Role): boolean {
  if (role === "admin" || role === "inspector") return true;
  return v.status === "draft" && v.created_by === userId;
}

/** Request Verification: the person who logged a draft, or an inspector / admin. */
export function canSend(v: Vehicle, userId: string, role: Role): boolean {
  return v.status === "draft" && (canVerify(role) || v.created_by === userId);
}

export const STATUS_LABEL: Record<VehicleStatus, string> = {
  draft: "Working",
  pending: "Pending",
  passed: "Verified",
};

/** Delete / recycle: super admin only (mirrors RLS). */
/** Bulk delete ("Delete all"): admin and inspector only. */
export const canDelete = (role: Role | undefined): boolean => role === "admin" || role === "inspector";

/** Single delete (mirrors RLS): admin / inspector any record; assistants only their own entries still in Working. */
export function canDeleteRow(v: Vehicle, userId: string, role: Role): boolean {
  if (role === "admin" || role === "inspector") return true;
  return v.status === "draft" && v.created_by === userId;
}

export interface ManagedUser {
  id: string;
  username: string;
  full_name: string | null;
  role: Role;
  created_by_name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  entries: number;
  verified: number;
}

export interface AdminStats {
  total: number;
  pending: number;
  verified: number;
  today: number;
  last7: number;
  trash: number;
  admins: number;
  inspectors: number;
  assistants: number;
  last_entry_at: string | null;
  last_verified_at: string | null;
  db_size: string;
  table_size: string;
}

export interface TrashRow {
  trash_id: number;
  deleted_at: string;
  deleted_by_name: string | null;
  id: number;
  registration_no: string | null;
  status: string | null;
  district: string | null;
  traffic_station: string | null;
  collected_by_or_operator_name: string | null;
}
