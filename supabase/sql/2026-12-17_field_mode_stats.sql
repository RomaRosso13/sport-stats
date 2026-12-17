-- ==========================================================================
-- Modo cancha unificado — estadísticas al instante
-- --------------------------------------------------------------------------
-- bump_stat(): suma o resta 1 (o n) a una estadística de un jugador en un
-- partido y lo guarda al momento (antes había que presionar "Guardar").
-- * Admin o Referi de la liga (misma regla que record_play).
-- * Solo jugadores de los dos equipos del partido.
-- * Con el partido Terminado, solo un Admin puede seguir corrigiendo.
-- * Nunca baja de 0. Dos celulares a la vez no se pisan (candado por jugador).
-- Requiere 2026-12-17_live_match.sql (usa live_assert_can_capture y match_league).
-- ==========================================================================

begin;

create or replace function public.bump_stat(p_match bigint, p_player bigint, p_stat text, p_delta integer default 1)
returns table (
  id bigint, player_id bigint, team_id bigint,
  touchdown integer, touchdown_pass integer, sacks integer, interceptions integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_local bigint;
  v_visit bigint;
  v_team bigint;
  v_category bigint;
  v_row bigint;
begin
  perform public.live_assert_can_capture(p_match);

  if p_stat not in ('touchdown', 'touchdown_pass', 'sacks', 'interceptions') then
    raise exception 'Estadística inválida' using errcode = '22023';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 20 then
    raise exception 'Cantidad inválida' using errcode = '22023';
  end if;

  select m.status, m.local_team_id::bigint, m.visit_team_id::bigint
    into v_status, v_local, v_visit
    from public."Match" m where m.id = p_match;

  if v_status = 'Terminado' and not (public.is_league_admin(public.match_league(p_match)) or public.is_superadmin()) then
    raise exception 'El partido ya terminó' using errcode = 'P0001';
  end if;

  select p.team_id::bigint, t.category_id::bigint
    into v_team, v_category
    from public."Player" p
    join public."Team" t on t.id = p.team_id
   where p.id = p_player;

  if v_team is null or v_team not in (v_local, v_visit) then
    raise exception 'El jugador no es de este partido' using errcode = '22023';
  end if;

  -- Un renglón por jugador y partido; el candado evita duplicados si dos
  -- personas capturan al mismo tiempo.
  perform pg_advisory_xact_lock(hashtext('bump_stat:' || p_match || ':' || p_player));

  select s.id::bigint into v_row
    from public."IndividualStats" s
   where s.match_id = p_match and s.player_id = p_player
   order by s.id
   limit 1;

  if v_row is null then
    if p_delta < 0 then
      raise exception 'No hay nada que restar' using errcode = 'P0002';
    end if;
    insert into public."IndividualStats" (match_id, player_id, team_id, category_id, touchdown, touchdown_pass, sacks, interceptions)
    values (p_match, p_player, v_team, v_category, 0, 0, 0, 0)
    returning "IndividualStats".id::bigint into v_row;
  end if;

  execute format(
    'update public."IndividualStats" set %1$I = greatest(0, coalesce(%1$I, 0) + $1) where id = $2',
    p_stat
  ) using p_delta, v_row;

  return query
    select s.id::bigint, s.player_id::bigint, s.team_id::bigint,
           coalesce(s.touchdown, 0)::integer, coalesce(s.touchdown_pass, 0)::integer,
           coalesce(s.sacks, 0)::integer, coalesce(s.interceptions, 0)::integer
      from public."IndividualStats" s
     where s.id = v_row;
end
$$;

revoke execute on function public.bump_stat(bigint, bigint, text, integer) from public, anon;
grant execute on function public.bump_stat(bigint, bigint, text, integer) to authenticated;

commit;
