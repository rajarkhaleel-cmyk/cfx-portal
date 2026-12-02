-- 013: repeat visits, collection box workflow, export schedules.

-- ============================================================
-- 1. Repeat visits: the same Vehicle No may arrive again and again.
--    Each arrival is its own row; visit_no counts the arrivals (1st, 2nd, 3rd, ...).
-- ============================================================
drop index if exists public.vehicles_jumper_no_key;
create index if not exists vehicles_jumper_no_idx on public.vehicles (upper(jumper_no));

alter table public.vehicles add column if not exists visit_no integer not null default 1;
update public.vehicles v set visit_no = r.rn
from (select id, row_number() over (partition by upper(jumper_no) order by id) as rn from public.vehicles) r
where r.id = v.id;
alter table public.vehicles drop constraint if exists vehicles_visit_no_positive;
alter table public.vehicles add constraint vehicles_visit_no_positive check (visit_no >= 1);

-- ============================================================
-- 2. Collection box: empty -> in_box -> collected (out of the box)
-- ============================================================
alter table public.vehicles add column if not exists collection_status text not null default 'empty';
alter table public.vehicles drop constraint if exists vehicles_collection_status_check;
alter table public.vehicles add constraint vehicles_collection_status_check
  check (collection_status in ('empty', 'in_box', 'collected'));
alter table public.vehicles add column if not exists box_placed_at timestamptz;
alter table public.vehicles add column if not exists box_placed_by_name text;
alter table public.vehicles add column if not exists collected_by_name text;
alter table public.vehicles add column if not exists collected_at timestamptz;
alter table public.vehicles add column if not exists collection_recorded_by_name text;
alter table public.vehicles drop constraint if exists vehicles_collected_needs_person;
alter table public.vehicles add constraint vehicles_collected_needs_person
  check (collection_status <> 'collected' or (collected_by_name is not null and collected_at is not null));
create index if not exists vehicles_collection_idx on public.vehicles (collection_status) where status = 'passed';

-- recycle bin keeps the new columns
alter table public.vehicles_trash add column if not exists visit_no integer;
alter table public.vehicles_trash add column if not exists collection_status text;
alter table public.vehicles_trash add column if not exists box_placed_at timestamptz;
alter table public.vehicles_trash add column if not exists box_placed_by_name text;
alter table public.vehicles_trash add column if not exists collected_by_name text;
alter table public.vehicles_trash add column if not exists collected_at timestamptz;
alter table public.vehicles_trash add column if not exists collection_recorded_by_name text;

-- ============================================================
-- 3. Insert trigger: normalise, count the visit, start with an empty box slot
-- ============================================================
create or replace function public.vehicles_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.registration_no := upper(regexp_replace(btrim(new.registration_no), '\s+', ' ', 'g'));
  new.jumper_no := upper(regexp_replace(btrim(coalesce(new.jumper_no, '')), '\s+', ' ', 'g'));
  if new.jumper_no = '' then raise exception 'Vehicle No is required'; end if;
  new.document_status := regexp_replace(btrim(coalesce(new.document_status, '')), '\s+', ' ', 'g');
  new.district := nullif(regexp_replace(btrim(coalesce(new.district, '')), '\s+', ' ', 'g'), '');
  new.traffic_station := nullif(regexp_replace(btrim(coalesce(new.traffic_station, '')), '\s+', ' ', 'g'), '');
  new.collected_by_or_operator_name := regexp_replace(btrim(coalesce(new.collected_by_or_operator_name, '')), '\s+', ' ', 'g');
  if new.collected_by_or_operator_name = '' then
    select coalesce(nullif(full_name, ''), email) into new.collected_by_or_operator_name
    from public.profiles where id = coalesce(new.created_by, auth.uid());
    new.collected_by_or_operator_name := coalesce(new.collected_by_or_operator_name, '');
  end if;
  if new.collected_by_or_operator_name = '' then raise exception 'Collected By is required'; end if;

  -- visit counter: 1st, 2nd, 3rd ... arrival of this Vehicle No (serialised per plate)
  perform pg_advisory_xact_lock(hashtext(new.jumper_no));
  select coalesce(max(visit_no), 0) + 1 into new.visit_no from public.vehicles where upper(jumper_no) = new.jumper_no;

  -- collection data is only ever set through collection_update()
  new.collection_status := 'empty';
  new.box_placed_at := null; new.box_placed_by_name := null;
  new.collected_by_name := null; new.collected_at := null; new.collection_recorded_by_name := null;
  return new;
end;
$$;

-- ============================================================
-- 4. Update guard: visit_no is system-managed, collection fields change only via collection_update()
-- ============================================================
create or replace function public.vehicles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.app_role();
  v_name text;
begin
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.date_of_entry := old.date_of_entry;

  new.registration_no := upper(regexp_replace(btrim(new.registration_no), '\s+', ' ', 'g'));
  new.jumper_no := upper(regexp_replace(btrim(coalesce(new.jumper_no, '')), '\s+', ' ', 'g'));
  if new.jumper_no = '' then raise exception 'Vehicle No is required'; end if;
  new.document_status := regexp_replace(btrim(coalesce(new.document_status, '')), '\s+', ' ', 'g');
  new.district := nullif(regexp_replace(btrim(coalesce(new.district, '')), '\s+', ' ', 'g'), '');
  new.traffic_station := nullif(regexp_replace(btrim(coalesce(new.traffic_station, '')), '\s+', ' ', 'g'), '');
  new.collected_by_or_operator_name := regexp_replace(btrim(coalesce(new.collected_by_or_operator_name, '')), '\s+', ' ', 'g');
  if new.collected_by_or_operator_name = '' then
    new.collected_by_or_operator_name := old.collected_by_or_operator_name;
  end if;

  -- visit number: fixed, unless the plate itself was corrected (then it joins the other plate's count)
  -- (restore from the recycle bin runs with the internal flag and may set it explicitly)
  if coalesce(current_setting('app.collection_rpc', true), '') <> '1' then
    new.visit_no := old.visit_no;
    if new.jumper_no is distinct from old.jumper_no then
      perform pg_advisory_xact_lock(hashtext(new.jumper_no));
      select coalesce(max(visit_no), 0) + 1 into new.visit_no
      from public.vehicles where upper(jumper_no) = new.jumper_no and id <> old.id;
    end if;
  end if;

  -- collection fields: untouchable by direct updates
  if coalesce(current_setting('app.collection_rpc', true), '') <> '1' then
    new.collection_status := old.collection_status;
    new.box_placed_at := old.box_placed_at;
    new.box_placed_by_name := old.box_placed_by_name;
    new.collected_by_name := old.collected_by_name;
    new.collected_at := old.collected_at;
    new.collection_recorded_by_name := old.collection_recorded_by_name;
  end if;

  if old.status = 'draft' and new.status = 'pending' then
    if not (v_role in ('inspector', 'admin') or old.created_by = auth.uid()) then
      raise exception 'Only the person who logged this entry can send it for verification';
    end if;
    if new.collected_by_or_operator_name = '' then raise exception 'Collected By is required before sending for verification'; end if;
    new.certificate_no := null; new.verified_by := null; new.verified_by_name := null; new.verified_at := null;
  elsif old.status = 'pending' and new.status = 'passed' then
    if v_role not in ('inspector', 'admin') then
      raise exception 'Only inspectors or admins can approve a record';
    end if;
    select coalesce(nullif(full_name, ''), email) into v_name from public.profiles where id = auth.uid();
    new.verified_by := auth.uid();
    new.verified_by_name := v_name;
    new.verified_at := now();
    new.certificate_no := 'CERT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('public.certificate_seq')::text, 5, '0');
    new.collection_status := 'empty';
    new.box_placed_at := null; new.box_placed_by_name := null;
    new.collected_by_name := null; new.collected_at := null; new.collection_recorded_by_name := null;
  elsif old.status = 'passed' and new.status = 'pending' then
    if v_role not in ('inspector', 'admin') then
      raise exception 'Only inspectors or admins can remove verification';
    end if;
    new.verified_by := null; new.verified_by_name := null; new.verified_at := null; new.certificate_no := null;
    new.collection_status := 'empty';
    new.box_placed_at := null; new.box_placed_by_name := null;
    new.collected_by_name := null; new.collected_at := null; new.collection_recorded_by_name := null;
  elsif new.status is distinct from old.status then
    raise exception 'Invalid status change';
  else
    new.certificate_no := old.certificate_no;
    new.verified_by := old.verified_by;
    new.verified_by_name := old.verified_by_name;
    new.verified_at := old.verified_at;
  end if;
  return new;
end;
$$;

-- ============================================================
-- 5. Collection box actions (any signed-in role; verified records only)
--    place          empty -> in_box
--    collect        empty / in_box -> collected  (who collected is mandatory)
--    return_to_box  collected -> in_box          (inspector / admin)
--    reset          any -> empty                 (inspector / admin)
-- ============================================================
create or replace function public.collection_update(p_ids bigint[], p_action text, p_collector text default null)
returns setof public.vehicles
language plpgsql security definer set search_path = public as $$
declare
  v_role text := public.app_role();
  v_name text;
  v_coll text := left(nullif(regexp_replace(btrim(coalesce(p_collector, '')), '\s+', ' ', 'g'), ''), 80);
begin
  if auth.uid() is null or v_role is null then raise exception 'Not authorised'; end if;
  if p_action not in ('place', 'collect', 'return_to_box', 'reset') then raise exception 'Unknown collection action'; end if;
  if p_action in ('return_to_box', 'reset') and v_role not in ('admin', 'inspector') then
    raise exception 'Only inspectors or admins can undo a collection step';
  end if;
  if p_action = 'collect' and v_coll is null then raise exception 'Enter who collected the document'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then return; end if;
  if array_length(p_ids, 1) > 500 then raise exception 'Too many records at once (maximum 500)'; end if;

  select coalesce(nullif(full_name, ''), email, username) into v_name from public.profiles where id = auth.uid();
  perform set_config('app.collection_rpc', '1', true);

  return query
  update public.vehicles as v set
    collection_status = case p_action when 'place' then 'in_box' when 'collect' then 'collected'
                                      when 'return_to_box' then 'in_box' else 'empty' end,
    box_placed_at = case p_action when 'place' then now()
                                  when 'collect' then coalesce(v.box_placed_at, now())
                                  when 'return_to_box' then coalesce(v.box_placed_at, now())
                                  else null end,
    box_placed_by_name = case p_action when 'place' then v_name
                                       when 'collect' then coalesce(v.box_placed_by_name, v_name)
                                       when 'return_to_box' then coalesce(v.box_placed_by_name, v_name)
                                       else null end,
    collected_by_name = case p_action when 'collect' then v_coll else null end,
    collected_at = case p_action when 'collect' then now() else null end,
    collection_recorded_by_name = case p_action when 'collect' then v_name else null end
  where v.id = any (p_ids) and v.status = 'passed'
    and ((p_action = 'place' and v.collection_status = 'empty')
      or (p_action = 'collect' and v.collection_status in ('empty', 'in_box'))
      or (p_action = 'return_to_box' and v.collection_status = 'collected')
      or (p_action = 'reset' and v.collection_status <> 'empty'))
  returning v.*;
end;
$$;
revoke execute on function public.collection_update(bigint[], text, text) from public, anon;
grant execute on function public.collection_update(bigint[], text, text) to authenticated;

-- ============================================================
-- 6. Recycle bin: keep / restore the new columns
-- ============================================================
create or replace function public.vehicles_archive_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.vehicles_trash
    (deleted_by, deleted_by_name, id, registration_no, jumper_no, document_status, date_of_entry, district,
     traffic_station, collected_by_or_operator_name, status, certificate_no, created_by, created_at,
     verified_by, verified_by_name, verified_at, visit_no, collection_status, box_placed_at, box_placed_by_name,
     collected_by_name, collected_at, collection_recorded_by_name)
  values
    (auth.uid(), (select coalesce(nullif(full_name, ''), email) from public.profiles where id = auth.uid()),
     old.id, old.registration_no, old.jumper_no, old.document_status, old.date_of_entry, old.district,
     old.traffic_station, old.collected_by_or_operator_name, old.status, old.certificate_no, old.created_by,
     old.created_at, old.verified_by, old.verified_by_name, old.verified_at, old.visit_no, old.collection_status,
     old.box_placed_at, old.box_placed_by_name, old.collected_by_name, old.collected_at,
     old.collection_recorded_by_name);
  return old;
end;
$$;

create or replace function public.admin_restore_vehicle(p_trash_id bigint)
returns bigint language plpgsql security definer set search_path = public, auth as $$
declare t public.vehicles_trash;
begin
  if public.app_role() is distinct from 'admin' then raise exception 'Only the administrator can restore records'; end if;
  select * into t from public.vehicles_trash where trash_id = p_trash_id;
  if not found then raise exception 'Record not found in the recycle bin'; end if;
  perform set_config('app.collection_rpc', '1', true);
  insert into public.vehicles
    (id, registration_no, jumper_no, document_status, date_of_entry, district, traffic_station,
     collected_by_or_operator_name, status, certificate_no, created_by, created_at,
     verified_by, verified_by_name, verified_at)
  overriding system value
  values
    (t.id, t.registration_no, coalesce(t.jumper_no, 'J-' || lpad(t.id::text, 5, '0')), t.document_status,
     t.date_of_entry, t.district, t.traffic_station,
     t.collected_by_or_operator_name, t.status, t.certificate_no,
     case when exists (select 1 from auth.users u where u.id = t.created_by) then t.created_by end,
     t.created_at,
     case when exists (select 1 from auth.users u where u.id = t.verified_by) then t.verified_by end,
     t.verified_by_name, t.verified_at);
  -- the insert trigger resets collection data / visit; put the archived values back
  update public.vehicles set
    visit_no = coalesce(t.visit_no, visit_no),
    collection_status = coalesce(t.collection_status, 'empty'),
    box_placed_at = t.box_placed_at, box_placed_by_name = t.box_placed_by_name,
    collected_by_name = t.collected_by_name, collected_at = t.collected_at,
    collection_recorded_by_name = t.collection_recorded_by_name
  where id = t.id;
  delete from public.vehicles_trash where trash_id = p_trash_id;
  return t.id;
end;
$$;

-- ============================================================
-- 7. Schedule Time Table (inspector / admin)
--    A schedule saves WHAT to export (scope, range, format) and WHEN it is due; the file itself is
--    generated in the browser ("Download Now"), so no files are stored on the server.
-- ============================================================
create table if not exists public.export_schedules (
  id bigint generated always as identity primary key,
  name text not null check (length(btrim(name)) between 1 and 80),
  scope text not null check (scope in ('all', 'verified', 'pending', 'collection')),
  preset text not null check (preset in ('today', 'tomorrow', 'all', 'from_date', 'date_range')),
  basis text not null default 'entry' check (basis in ('entry', 'verified', 'collected')),
  from_date date,
  to_date date,
  from_time time,
  to_time time,
  format text not null check (format in ('xlsx', 'docx', 'pdf')),
  run_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  last_run_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  constraint export_schedules_dates_ok check (to_date is null or from_date is null or to_date >= from_date)
);
create index if not exists export_schedules_run_idx on public.export_schedules (run_at);

create or replace function public.export_schedules_before_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    select coalesce(nullif(full_name, ''), email, username) into new.created_by_name
    from public.profiles where id = auth.uid();
    new.status := 'scheduled';
    new.last_run_at := null;
  else
    new.created_by := old.created_by;
    new.created_by_name := old.created_by_name;
    new.created_at := old.created_at;
  end if;
  new.name := regexp_replace(btrim(new.name), '\s+', ' ', 'g');
  return new;
end;
$$;
revoke execute on function public.export_schedules_before_write() from public, anon, authenticated;
drop trigger if exists export_schedules_before_write on public.export_schedules;
create trigger export_schedules_before_write before insert or update on public.export_schedules
  for each row execute function public.export_schedules_before_write();

alter table public.export_schedules enable row level security;
drop policy if exists "export_schedules_select" on public.export_schedules;
create policy "export_schedules_select" on public.export_schedules for select to authenticated
  using (public.app_role() in ('admin', 'inspector'));
drop policy if exists "export_schedules_insert" on public.export_schedules;
create policy "export_schedules_insert" on public.export_schedules for insert to authenticated
  with check (public.app_role() in ('admin', 'inspector'));
drop policy if exists "export_schedules_update" on public.export_schedules;
create policy "export_schedules_update" on public.export_schedules for update to authenticated
  using (public.app_role() in ('admin', 'inspector')) with check (public.app_role() in ('admin', 'inspector'));
drop policy if exists "export_schedules_delete" on public.export_schedules;
create policy "export_schedules_delete" on public.export_schedules for delete to authenticated
  using (public.app_role() in ('admin', 'inspector'));
revoke all on public.export_schedules from anon;
