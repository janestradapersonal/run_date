-- =====================================================================
-- RUN DATE · Migración 002: registro solo con nombre + "Continuar con Google"
-- Pegar en Supabase → SQL Editor → Run (después de schema.sql).
-- =====================================================================

alter table runners alter column email drop not null;
alter table runners add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

-- El registro antiguo con email ya no se usa
drop function if exists register(text, text, text);

-- Registro rápido: solo nombre (+ Strava opcional). La cuenta vive en este móvil.
create or replace function register_anon(p_name text, p_strava text default null) returns json
language plpgsql security definer set search_path = public as $$
declare r runners;
begin
  insert into runners (name, strava) values (trim(p_name), nullif(trim(p_strava), ''))
  returning * into r;
  return json_build_object('token', r.token, 'id', r.id, 'name', r.name, 'strava', r.strava, 'has_google', false);
end $$;

-- Entrar con Google (necesita el JWT del usuario de Supabase Auth).
--  · Si esa cuenta de Google ya tiene corredor → devuelve su llave (recuperar en otro móvil).
--  · Si este móvil ya tenía corredor sin Google → lo vincula.
--  · Si no → crea corredor con el nombre de Google.
create or replace function google_login(p_token uuid default null, p_name text default null, p_strava text default null) returns json
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r runners; meta jsonb; v_name text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  select * into r from runners where auth_user_id = uid;
  if not found and p_token is not null then
    update runners set auth_user_id = uid where token = p_token and auth_user_id is null returning * into r;
  end if;
  if r.id is null then
    select raw_user_meta_data into meta from auth.users where id = uid;
    v_name := coalesce(nullif(trim(p_name), ''),
                       split_part(coalesce(meta->>'full_name', meta->>'name', ''), ' ', 1));
    if char_length(coalesce(v_name, '')) < 2 then v_name := 'Corredor'; end if;
    insert into runners (name, strava, auth_user_id)
    values (left(v_name, 40), nullif(trim(p_strava), ''), uid)
    returning * into r;
  elsif nullif(trim(p_strava), '') is not null and r.strava is null then
    update runners set strava = trim(p_strava) where id = r.id returning * into r;
  end if;

  return json_build_object('token', r.token, 'id', r.id, 'name', r.name, 'strava', r.strava, 'has_google', true);
end $$;

-- get_me ahora dice si la cuenta está guardada con Google
create or replace function get_me(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare r runners := rd_runner(p_token);
begin
  return json_build_object('id', r.id, 'name', r.name, 'strava', r.strava, 'server_now', now(),
    'has_google', r.auth_user_id is not null,
    'active', (select json_build_object('attempt_id', id, 'started_at', started_at) from attempts
               where runner_id = r.id and status = 'running' and started_at > now() - interval '2 hours'
               order by started_at desc limit 1),
    'attempts', coalesce((select json_agg(json_build_object('id', id, 'month', month, 'started_at', started_at,
                 'duration_ms', duration_ms) order by started_at desc)
                 from attempts where runner_id = r.id and status = 'finished'), '[]'::json));
end $$;

grant execute on function register_anon(text, text) to anon, authenticated;
grant execute on function google_login(uuid, text, text) to authenticated;
revoke execute on function google_login(uuid, text, text) from anon, public;
