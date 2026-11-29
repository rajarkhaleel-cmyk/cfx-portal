-- Raise the minimum password length for admin/inspector-created accounts from 6 to 8.
do $$
declare f text; d text;
begin
  foreach f in array array['public.create_user(text,text,text,text)','public.set_user_password(uuid,text)'] loop
    d := pg_get_functiondef(f::regprocedure);
    d := replace(d, '< 6 then raise exception ''Password must be at least 6 characters''', '< 8 then raise exception ''Password must be at least 8 characters''');
    execute d;
  end loop;
end $$;
