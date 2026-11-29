-- Trigger / helper functions are not meant to be called through the API.
revoke execute on function public.vehicles_before_insert() from public, anon, authenticated;
revoke execute on function public.vehicles_guard() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.app_role() from public, anon;
grant execute on function public.app_role() to authenticated;
