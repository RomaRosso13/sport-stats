-- ==========================================================================
-- Mejoras · A2 + B5 — Partido en vivo y bitácora de jugadas
-- --------------------------------------------------------------------------
-- * Match.live_since: cuándo empezó el partido en vivo (null = no ha empezado).
--   La app lo considera "en vivo" mientras siga Pendiente y no pasen 4 horas.
-- * MatchPlay: cada jugada capturada en el modo cancha (TD, +1, +2, safety),
--   con el marcador después de la jugada y quién la capturó.
-- * Funciones start_live / record_play / undo_last_play: la ÚNICA forma de
--   escribir jugadas. Revisan que seas Admin o Referi de la liga y suman los
--   puntos del lado del servidor (dos celulares no se pisan).
-- * Realtime en Match para que los aficionados vean el marcador al momento.
-- Todo en una transacción.
-- ==========================================================================

begin;

alter table public."Match" add column if not exists live_since timestamptz;

create table if not exists public."MatchPlay" (
  id          bigserial primary key,
  match_id    bigint not null references public."Match"(id) on delete cascade,
  side        text not null check (side in ('local', 'visit')),
  kind        text not null check (kind in ('td', 'pat1', 'pat2', 'safety')),
  points      smallint not null,
  period      smallint check (period in (1, 2)),
  local_after smallint not null,
  visit_after smallint not null,
  created_by  bigint references public."User"(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_matchplay_match on public."MatchPlay" (match_id, id);
create index if not exists idx_matchplay_created_by on public."MatchPlay" (created_by);

alter table public."MatchPlay" enable row level security;
drop policy if exists matchplay_public_read on public."MatchPlay";
create policy matchplay_public_read on public."MatchPlay" for select using (true);

-- Nadie escribe directo: solo con las funciones de abajo.
revoke insert, update, delete, truncate, trigger, references on public."MatchPlay" from anon, authenticated;

-- --------------------------------------------------------------------------
-- Auxiliares
-- --------------------------------------------------------------------------
create or replace function public.match_league(p_match bigint)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select s.league_id::bigint
  from public."Match" m
  join public."Matchday" md on md.id = m.matchday_id
  join public."Category" c on c.id = md.category_id
  join public."Season" s on s.id = c.season_id
  where m.id = p_match
$$;

create or replace function public.live_assert_can_capture(p_match bigint)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare v_league bigint;
begin
  v_league := public.match_league(p_match);
  if v_league is null then
    raise exception 'Partido no encontrado' using errcode = 'P0002';
  end if;
  if not (public.is_league_admin(v_league) or public.is_league_staff(v_league) or public.is_superadmin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
end
$$;

revoke execute on function public.match_league(bigint) from public, anon, authenticated;
revoke execute on function public.live_assert_can_capture(bigint) from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- Empezar en vivo (sin jugada todavía: el marcador queda 0–0)
-- --------------------------------------------------------------------------
create or replace function public.start_live(p_match bigint)
returns table (local_points integer, visit_points integer, live_since timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_since timestamptz;
begin
  perform public.live_assert_can_capture(p_match);

  select m.status, m.live_since into v_status, v_since from public."Match" m where m.id = p_match for update;
  if v_status = 'Terminado' then
    raise exception 'El partido ya terminó' using errcode = 'P0001';
  end if;

  update public."Match" m
     set live_since   = coalesce(m.live_since, now()),
         local_points = coalesce(m.local_points, 0),
         visit_points = coalesce(m.visit_points, 0)
   where m.id = p_match;

  if v_since is null then
    perform public.log_activity(
      public.match_league(p_match), 'match.live', 'match', p_match,
      'empezó en vivo ' || public.activity_team_name(m.local_team_id) || ' vs ' || public.activity_team_name(m.visit_team_id),
      '/partido/' || p_match, 0)
    from public."Match" m where m.id = p_match;
  end if;

  return query select m.local_points::integer, m.visit_points::integer, m.live_since from public."Match" m where m.id = p_match;
end
$$;

-- --------------------------------------------------------------------------
-- Registrar una jugada
-- --------------------------------------------------------------------------
create or replace function public.record_play(p_match bigint, p_side text, p_kind text, p_period smallint default null)
returns table (local_points integer, visit_points integer, live_since timestamptz, play_id bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points smallint;
  v_status text;
  v_local integer;
  v_visit integer;
  v_play bigint;
begin
  perform public.live_assert_can_capture(p_match);

  if p_side not in ('local', 'visit') then
    raise exception 'Lado inválido' using errcode = '22023';
  end if;
  v_points := case p_kind when 'td' then 6 when 'pat1' then 1 when 'pat2' then 2 when 'safety' then 2 end;
  if v_points is null then
    raise exception 'Jugada inválida' using errcode = '22023';
  end if;

  select m.status into v_status from public."Match" m where m.id = p_match for update;
  if v_status = 'Terminado' then
    raise exception 'El partido ya terminó' using errcode = 'P0001';
  end if;

  update public."Match" m
     set local_points = coalesce(m.local_points, 0) + case when p_side = 'local' then v_points else 0 end,
         visit_points = coalesce(m.visit_points, 0) + case when p_side = 'visit' then v_points else 0 end,
         live_since   = coalesce(m.live_since, now())
   where m.id = p_match
  returning m.local_points, m.visit_points into v_local, v_visit;

  insert into public."MatchPlay" (match_id, side, kind, points, period, local_after, visit_after, created_by)
  values (p_match, p_side, p_kind, v_points, p_period, v_local, v_visit, public.app_user_id())
  returning id into v_play;

  return query select v_local, v_visit, m.live_since, v_play from public."Match" m where m.id = p_match;
end
$$;

-- --------------------------------------------------------------------------
-- Deshacer la última jugada guardada de ese partido
-- --------------------------------------------------------------------------
create or replace function public.undo_last_play(p_match bigint)
returns table (local_points integer, visit_points integer, live_since timestamptz, play_id bigint)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_play public."MatchPlay"%rowtype;
  v_status text;
  v_local integer;
  v_visit integer;
begin
  perform public.live_assert_can_capture(p_match);

  select m.status into v_status from public."Match" m where m.id = p_match for update;
  if v_status = 'Terminado' then
    raise exception 'El partido ya terminó' using errcode = 'P0001';
  end if;

  select * into v_play from public."MatchPlay" p where p.match_id = p_match order by p.id desc limit 1;
  if not found then
    raise exception 'No hay jugadas para deshacer' using errcode = 'P0002';
  end if;

  delete from public."MatchPlay" p where p.id = v_play.id;

  update public."Match" m
     set local_points = greatest(0, coalesce(m.local_points, 0) - case when v_play.side = 'local' then v_play.points else 0 end),
         visit_points = greatest(0, coalesce(m.visit_points, 0) - case when v_play.side = 'visit' then v_play.points else 0 end)
   where m.id = p_match
  returning m.local_points, m.visit_points into v_local, v_visit;

  return query select v_local, v_visit, m.live_since, v_play.id from public."Match" m where m.id = p_match;
end
$$;

revoke execute on function public.start_live(bigint) from public, anon;
revoke execute on function public.record_play(bigint, text, text, smallint) from public, anon;
revoke execute on function public.undo_last_play(bigint) from public, anon;
grant execute on function public.start_live(bigint) to authenticated;
grant execute on function public.record_play(bigint, text, text, smallint) to authenticated;
grant execute on function public.undo_last_play(bigint) to authenticated;

-- --------------------------------------------------------------------------
-- Realtime: los cambios de Match llegan a la app al momento
-- --------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public."Match";
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

commit;
