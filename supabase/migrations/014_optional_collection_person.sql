-- 014: Collection Person is optional, blank by default and editable everywhere.
-- The logged-in assistant / inspector name is never stamped into record rows any more.

alter table public.vehicles alter column collected_by_or_operator_name drop not null;
alter table public.vehicles alter column collected_by_or_operator_name set default '';

create or replace function public.vehicles_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.registration_no := upper(regexp_replace(btrim(new.registration_no), '\s+', ' ', 'g'));
  new.jumper_no := upper(regexp_replace(btrim(coalesce(new.jumper_no, '')), '\s+', ' ', 'g'));
  if new.jumper_no = '' then raise exception 'Vehicle No is required'; end if;
  new.document_status := regexp_replace(btrim(coalesce(new.document_status, '')), '\s+', ' ', 'g');
  new.district := nullif(regexp_replace(btrim(coalesce(new.district, '')), '\s+', ' ', 'g'), '');
  new.traffic_station := nullif(regexp_replace(btrim(coalesce(new.traffic_station, '')), '\s+', ' ', 'g'), '');
  -- Collection Person is optional free text: blank by default, never filled from the logged-in user
  new.collected_by_or_operator_name := '';
  new.collected_by_name := nullif(left(regexp_replace(btrim(coalesce(new.collected_by_name, '')), '\s+', ' ', 'g'), 80), '');

  -- visit counter: 1st, 2nd, 3rd ... arrival of this Vehicle No (serialised per plate)
  perform pg_advisory_xact_lock(hashtext(new.jumper_no));
  select coalesce(max(visit_no), 0) + 1 into new.visit_no from public.vehicles where upper(jumper_no) = new.jumper_no;

  -- collection data is only ever set through collection_update()
  new.collection_status := 'empty';
  new.box_placed_at := null; new.box_placed_by_name := null;
  new.collected_at := null; new.collection_recorded_by_name := null;
  return new;
end;
$$;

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
  new.collected_by_or_operator_name := '';
  new.collected_by_name := nullif(left(regexp_replace(btrim(coalesce(new.collected_by_name, '')), '\s+', ' ', 'g'), 80), '');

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
    new.collected_at := old.collected_at;
    new.collection_recorded_by_name := old.collection_recorded_by_name;
  end if;

  if new.collection_status = 'collected' and new.collected_by_name is null then
    raise exception 'Collection Person cannot be blank once the certificate is collected';
  end if;

  if old.status = 'draft' and new.status = 'pending' then
    if not (v_role in ('inspector', 'admin') or old.created_by = auth.uid()) then
      raise exception 'Only the person who logged this entry can send it for verification';
    end if;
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
    new.collected_at := null; new.collection_recorded_by_name := null;
  elsif old.status = 'passed' and new.status = 'pending' then
    if v_role not in ('inspector', 'admin') then
      raise exception 'Only inspectors or admins can remove verification';
    end if;
    new.verified_by := null; new.verified_by_name := null; new.verified_at := null; new.certificate_no := null;
    new.collection_status := 'empty';
    new.box_placed_at := null; new.box_placed_by_name := null;
    new.collected_at := null; new.collection_recorded_by_name := null;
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
    collected_by_name = case p_action when 'collect' then v_coll else v.collected_by_name end,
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

-- Edit the Collection Person of any record (any signed-in role). Blank clears it, except on collected records.
create or replace function public.set_collection_person(p_id bigint, p_name text)
returns setof public.vehicles
language plpgsql security definer set search_path = public as $$
declare
  v_name text := left(nullif(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'), ''), 80);
begin
  if auth.uid() is null or public.app_role() is null then raise exception 'Not authorised'; end if;
  perform set_config('app.collection_rpc', '1', true);
  return query
  update public.vehicles v set collected_by_name = v_name
   where v.id = p_id and not (v.collection_status = 'collected' and v_name is null)
  returning v.*;
end;
$$;
revoke execute on function public.set_collection_person(bigint, text) from public, anon;
grant execute on function public.set_collection_person(bigint, text) to authenticated;

-- ---- data clean-up (runs last, so the new trigger rules apply) ----
select set_config('app.collection_rpc', '1', false);
-- The old column held the assistant's name (auto-filled from the login, e.g. "Asim afridi"). Blank it everywhere;
-- real collectors live in collected_by_name and are left untouched.
update public.vehicles set collected_by_or_operator_name = '' where collected_by_or_operator_name <> '';

select set_config('app.collection_rpc', '', false);
