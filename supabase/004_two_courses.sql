-- =====================================================================
-- SOCIAL RACE · Migración 004: dos carreras (correr en el Passeig Marítim
-- y bici en el Tibidabo). La etiqueta NFC que tocas decide la carrera.
-- =====================================================================

create table if not exists courses (
  id            text primary key,
  name          text not null,
  sport         text not null check (sport in ('run','bike')),
  distance_m    int  not null,
  start_key     text not null unique,
  finish_key    text not null unique,
  start_label   text not null,
  finish_label  text not null,
  min_pace_s_km int  not null,      -- más rápido que esto = trampa
  sort          int  not null default 0
);
alter table courses enable row level security;

insert into courses (id, name, sport, distance_m, start_key, finish_key, start_label, finish_label, min_pace_s_km, sort) values
  ('mar',      'Passeig Marítim',    'run',  2100, '75eb7b929449', '37a0aec796ca', 'Hotel Vela',        'Final del Passeig Marítim', 150, 1),
  ('tibidabo', 'Subida al Tibidabo', 'bike', 4500, 'f84196128d6d', 'ebf1f935f813', 'Salida de la subida', 'Cima del Tibidabo',       60, 2)
on conflict (id) do nothing;

alter table attempts add column if not exists course_id text not null default 'mar' references courses(id);
create index if not exists attempts_course_month_idx on attempts(course_id, month, status);

-- ---------- Info pública: lista de carreras (sin claves) ----------
create or replace function public_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'month', rd_month(),
    'server_now', now(),
    'courses', (select json_agg(json_build_object(
        'id', id, 'name', name, 'sport', sport, 'distance_m', distance_m,
        'start_label', start_label, 'finish_label', finish_label) order by sort) from courses)
  )
$$;

-- ---------- NFC de SALIDA: la clave decide la carrera ----------
create or replace function start_run(p_token uuid, p_key text) returns json
language plpgsql security definer set search_path = public as $$
declare r runners := rd_runner(p_token); c courses; a attempts;
begin
  select * into c from courses where start_key = p_key;
  if not found then raise exception 'bad_key'; end if;
  update attempts set status = 'abandoned' where runner_id = r.id and status = 'running';
  insert into attempts (runner_id, month, course_id) values (r.id, rd_month(), c.id) returning * into a;
  return json_build_object('attempt_id', a.id, 'started_at', a.started_at, 'server_now', now(), 'course_id', c.id);
end $$;

-- ---------- NFC de META ----------
create or replace function finish_run(p_token uuid, p_key text) returns json
language plpgsql security definer set search_path = public as $$
declare r runners := rd_runner(p_token); c courses; a attempts;
        v_ms int; v_best int; v_rank int; v_total int; v_count int;
begin
  select * into c from courses where finish_key = p_key;
  if not found then raise exception 'bad_key'; end if;

  select * into a from attempts
  where runner_id = r.id and status = 'running' and course_id = c.id
  order by started_at desc limit 1;
  if not found then
    if exists (select 1 from attempts where runner_id = r.id and status = 'running') then
      raise exception 'wrong_course';
    end if;
    raise exception 'no_active_run';
  end if;

  v_ms := (extract(epoch from (now() - a.started_at)) * 1000)::int;
  if v_ms > 7200 * 1000 then
    update attempts set status = 'abandoned' where id = a.id;
    raise exception 'run_expired';
  end if;
  if v_ms < c.min_pace_s_km * c.distance_m then raise exception 'too_fast'; end if;

  update attempts set finished_at = now(), duration_ms = v_ms, status = 'finished' where id = a.id;

  select min(duration_ms), count(*) into v_best, v_count
  from attempts where runner_id = r.id and course_id = c.id and month = a.month and status = 'finished';

  with bests as (
    select runner_id, min(duration_ms) b from attempts
    where course_id = c.id and month = a.month and status = 'finished' group by runner_id
  )
  select (select count(*) from bests where b < v_best) + 1, (select count(*) from bests)
  into v_rank, v_total;

  return json_build_object(
    'course_id', c.id, 'sport', c.sport, 'duration_ms', v_ms, 'distance_m', c.distance_m,
    'best_ms', v_best, 'is_best', v_ms = v_best, 'attempts', v_count,
    'rank', v_rank, 'total', v_total, 'month', a.month);
end $$;

-- ---------- Mi perfil: intentos con su carrera ----------
create or replace function get_me(p_token uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare r runners := rd_runner(p_token);
begin
  return json_build_object('id', r.id, 'name', r.name, 'strava', r.strava, 'server_now', now(),
    'has_google', r.auth_user_id is not null,
    'active', (select json_build_object('attempt_id', id, 'started_at', started_at, 'course_id', course_id) from attempts
               where runner_id = r.id and status = 'running' and started_at > now() - interval '2 hours'
               order by started_at desc limit 1),
    'attempts', coalesce((select json_agg(json_build_object('id', id, 'course_id', course_id, 'month', month,
                 'started_at', started_at, 'duration_ms', duration_ms) order by started_at desc)
                 from attempts where runner_id = r.id and status = 'finished'), '[]'::json));
end $$;

-- ---------- Ranking por carrera y mes ----------
drop function if exists leaderboard(text);
create or replace function leaderboard(p_course text default 'mar', p_month text default null) returns json
language sql stable security definer set search_path = public as $$
  with m as (select coalesce(p_month, rd_month()) as mo),
  b as (
    select a.runner_id, min(a.duration_ms) best_ms, count(*) attempts
    from attempts a, m
    where a.month = m.mo and a.status = 'finished' and a.course_id = coalesce(p_course, 'mar')
    group by a.runner_id
  )
  select coalesce(json_agg(json_build_object(
      'id', r.id, 'name', r.name, 'strava', r.strava,
      'best_ms', b.best_ms, 'attempts', b.attempts) order by b.best_ms), '[]'::json)
  from b join runners r on r.id = b.runner_id
$$;

grant execute on function public_info(), start_run(uuid, text), finish_run(uuid, text),
  get_me(uuid), leaderboard(text, text) to anon, authenticated;
