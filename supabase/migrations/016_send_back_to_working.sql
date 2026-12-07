-- 016: Undo / send back. Inspectors and admins can return a Pending record to Working (draft),
-- so it can be corrected and re-requested. (Verified -> Pending already existed as Unverify.)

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
  elsif old.status = 'pending' and new.status = 'draft' then
    -- Undo a verification request: inspector / admin sends it back to the Working queue
    if v_role not in ('inspector', 'admin') then
      raise exception 'Only inspectors or admins can send a record back to Working';
    end if;
    new.certificate_no := null; new.verified_by := null; new.verified_by_name := null; new.verified_at := null;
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
