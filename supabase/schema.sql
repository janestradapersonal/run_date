-- =====================================================================
-- RUN DATE · Esquema de base de datos (Supabase / Postgres)
-- Pega TODO este archivo en Supabase → SQL Editor → Run.
-- La hora de salida y de llegada la pone SIEMPRE el servidor (now()),
-- así da igual que al corredor se le apague el móvil por el camino.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Configuración del recorrido (una sola fila) ----------
create table if not exists settings (
  id               int primary key default 1 check (id = 1),
  course_name      text not null default 'Hotel Vela → Final del Passeig Marítim',
  distance_m       int  not null default 2100,
  start_key        text not null,          -- va dentro del enlace de la NFC de SALIDA
  finish_key       text not null,          -- va dentro del enlace de la NFC de META
  min_pace_s_km    int  not null default 150,   -- más rápido que 2:30/km = trampa
  max_duration_s   int  not null default 7200   -- una salida caduca a las 2 h
);

insert into settings (id, start_key, finish_key)
values (1, '75eb7b929449', '37a0aec796ca')
on conflict (id) do nothing;

-- ---------- Corredores ----------
create table if not exists runners (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 2 and 40),
  email      text not null unique,
  strava     text check (strava is null or strava like 'https://www.strava.com/%'),
  token      uuid not null unique default gen_random_uuid(),   -- "llave" secreta guardada en el móvil
  created_at timestamptz not null default now()
);

-- ---------- Intentos ----------
create table if not exists attempts (
  id          bigserial primary key,
  runner_id   uuid not null references runners(id) on delete cascade,
  month       text not null,                       -- '2026-12' → la carrera del mes
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms int,
  status      text not null default 'running' check (status in ('running','finished','abandoned'))
);
create index if not exists attempts_runner_idx on attempts(runner_id, started_at desc);
create index if not exists attempts_month_idx  on attempts(month, status);

-- Nadie puede leer/escribir las tablas directamente: todo pasa por las funciones de abajo.
alter table settings enable row level security;
alter table runners  enable row level security;
alter table attempts enable row level security;

-- ---------- Utilidades ----------
create or replace function rd_month() returns text
language sql stable as $$
  select to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM')
$$;

create or replace function rd_runner(p_token uuid) returns runners
language plpgsql stable security definer set search_path = public as $$
declare r runners;
begin
  select * into r from runners where token = p_token;
  if not found then raise exception 'unknown_runner'; end if;
  return r;
end $$;

-- ---------- API pública ----------

-- Info del recorrido y hora del servidor
create or replace function public_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'course_name', course_name,
    'distance_m',  distance_m,
    'month',       rd_month(),
    'server_now',  now()
  ) from settings where id = 1
$$;

-- Registro (o recuperar cuenta si el email ya existe y el nombre coincide)
create or replace function register(p_name text, p_email text, p_strava text default null) returns json
language plpgsql security definer set search_path = public as $$
declare r runners; v_email text := lower(trim(p_email));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  select * into r from runners where email = v_email;
  if found then
    if lower(trim(r.name)) <> lower(trim(p_name)) then raise exception 'email_taken'; end if;
    if nullif(trim(p_strava), '') is not null then
      update runners set strava = trim(p_strava) where id = r.id returning * into r;
    end if;
  else
    insert into runners (name, email, strava)
    values (trim(p_name), v_email, nullif(trim(p_strava), ''))
    returning * into r;
  end if;
  return json_build_object('token', r.token, 'id', r.id, 'name', r.name, 'strava', r.strava);
end $$;

create or replace function update_profile(p_token uuid, p_name text, p_strava text) returns json
language plpgsql security definer set search_path = public as $$
declare r runners := rd_runner(p_token);
begin
  update runners set name = trim(p_name), strava = nullif(trim(p_strava), '')
  where id = r.id returning * into r;
  return json_build_object('id', r.id, 'name', r.name, 'strava', r.strava);
end $$;

-- NFC de SALIDA
create or replace function start_run(p_token uuid, p_key text) returns json
language plpgsql security definer set search_path = public as $$
declare r runners := rd_runner(p_token); s settings; a attempts;
begin
  select * into s from settings where id = 1;
  if p_key is distinct from s.start_key then raise exception 'bad_key'; end if;
  update attempts set status = 'abandoned' where runner_id = r.id and status = 'running';
  insert into attempts (runner_id, month) values (r.id, rd_month()) returning * into a;
  return json_build_object('attempt_id', a.id, 'started_at', a.started_at, 'server_now', now());
end $$;

-- NFC de META
create or replace function finish_run(p_token uuid, p_key text) returns json
language plpgsql security definer set search_path = public as $$
declare r runners := rd_runner(p_token); s settings; a attempts; v_ms int; v_best int; v_rank int; v_total int; v_count int;
begin
  select * into s from settings where id = 1;
  if p_key is distinct from s.finish_key then raise exception 'bad_key'; end if;

  select * into a from attempts
  where runner_id = r.id and status = 'running'
  order by started_at desc limit 1;
  if not found then raise exception 'no_active_run'; end if;

  v_ms := (extract(epoch from (now() - a.started_at)) * 1000)::int;
  if v_ms > s.max_duration_s * 1000 then
    update attempts set status = 'abandoned' where id = a.id;
    raise exception 'run_expired';
  end if;
  if v_ms < s.min_pace_s_km * s.distance_m then   -- (s/km * m) = ms
    raise exception 'too_fast';
  end if;

  update attempts set finished_at = now(), duration_ms = v_ms, status = 'finished' where id = a.id;

  select min(duration_ms), count(*) into v_best, v_count
  from attempts where runner_id = r.id and month = a.month and status = 'finished';

  with bests as (
    select runner_id, min(duration_ms) b from attempts
    where month = a.month and status = 'finished' group by runner_id
  )
  select (select count(*) from bests where b < v_best) + 1, (select count(*) from bests)
  into v_rank, v_total;

  return json_build_object(
    'duration_ms', v_ms, 'distance_m', s.distance_m, 'best_ms', v_best,
    'is_best', v_ms = v_best, 'attempts', v_count, 'rank', v_rank, 'total', v_total,
    'month', a.month);
end $$;

create or replace function cancel_run(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r runners := rd_runner(p_token);
begin
  update attempts set status = 'abandoned' where runner_id = r.id and status = 'running';
end $$;

-- Mi perfil + historial
create or replace function get_me(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare r runners := rd_runner(p_token);
begin
  return json_build_object(
    'id', r.id, 'name', r.name, 'strava', r.strava, 'server_now', now(),
    'active', (select json_build_object('attempt_id', id, 'started_at', started_at)
               from attempts where runner_id = r.id and status = 'running'
                 and started_at > now() - interval '2 hours'
               order by started_at desc limit 1),
    'attempts', coalesce((select json_agg(json_build_object(
                    'id', id, 'month', month, 'started_at', started_at,
                    'duration_ms', duration_ms) order by started_at desc)
                 from attempts where runner_id = r.id and status = 'finished'), '[]'::json)
  );
end $$;

-- Clasificación del mes (sin emails)
create or replace function leaderboard(p_month text default null) returns json
language sql stable security definer set search_path = public as $$
  with m as (select coalesce(p_month, rd_month()) month),
  b as (
    select a.runner_id, min(a.duration_ms) best_ms, count(*) attempts
    from attempts a, m where a.month = m.month and a.status = 'finished'
    group by a.runner_id
  )
  select coalesce(json_agg(json_build_object(
      'id', r.id, 'name', r.name, 'strava', r.strava,
      'best_ms', b.best_ms, 'attempts', b.attempts) order by b.best_ms), '[]'::json)
  from b join runners r on r.id = b.runner_id
$$;

grant execute on function public_info, register, update_profile, start_run, finish_run,
  cancel_run, get_me, leaderboard to anon, authenticated;
revoke execute on function rd_runner(uuid) from anon, authenticated, public;
