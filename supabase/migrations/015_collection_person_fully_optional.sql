-- 015: Collection Person is fully optional, even for collected records, and editable at any time.
alter table public.vehicles drop constraint if exists vehicles_collected_needs_person;
alter table public.vehicles add constraint vehicles_collected_needs_date check (collection_status <> 'collected' or collected_at is not null);
-- vehicles_guard / collection_update / set_collection_person no longer require a name
-- (patched in place on the live database; see 014 for the base definitions).
