-- ============================================================================
-- Mejoras · B1.2 — Actividad reciente
-- ----------------------------------------------------------------------------
-- Bitácora de lo que pasa en cada liga ("Ana capturó Halcones 21–14 Toros").
-- Se llena SOLA con disparadores, se haga el cambio desde donde se haga.
--  - Solo los administradores (Admin / SuperAdmin) de la liga pueden leerla.
--  - Nadie puede escribirla, editarla ni borrarla desde la app.
--  - Guardados repetidos de lo mismo, por la misma persona, en pocos minutos
--    se juntan en un solo renglón.
--  - Lo que tenga más de 6 meses se borra solo.
--
-- Correr una sola vez en Supabase → SQL Editor. Se puede volver a correr sin
-- problema (reemplaza funciones y disparadores).
-- ============================================================================

create table if not exists public."ActivityLog" (
  id bigint generated always as identity primary key,
  league_id bigint not null references public."League"(id) on delete cascade,
  actor_user_id bigint references public."User"(id) on delete set null,
  actor_name text,
  action text not null,          -- p. ej. 'match.captured'
  entity text not null,          -- match, matchday, team, player, member, season, league, document, hero
  entity_id bigint,
  summary text not null,         -- frase sin el nombre de quien lo hizo
  summary_many text,             -- frase para varios ("agregó {n} jugadores a Halcones")
  link text,                     -- ruta dentro de la liga ('/partido/12')
  count integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists activitylog_league_updated_idx on public."ActivityLog" (league_id, updated_at desc);
create index if not exists activitylog_updated_idx on public."ActivityLog" (updated_at);

alter table public."ActivityLog" enable row level security;

drop policy if exists "Admins leen la actividad de su liga" on public."ActivityLog";
create policy "Admins leen la actividad de su liga"
  on public."ActivityLog" for select to authenticated
  using (
    exists (
      select 1
      from public."League_User" lu
      join public."User" u on u.id = lu.user_id
      where lu.league_id = "ActivityLog".league_id
        and u.auth_user_id = auth.uid()
        and lu.role in ('Admin', 'SuperAdmin')
    )
  );

-- ---------------------------------------------------------------------------
-- Ayudantes: a qué liga pertenece cada cosa
-- ---------------------------------------------------------------------------

create or replace function public.activity_league_of_category(p_category bigint)
returns bigint language sql stable security definer set search_path = public as $$
  select s.league_id from "Category" c join "Season" s on s.id = c.season_id where c.id = p_category
$$;

create or replace function public.activity_league_of_matchday(p_matchday bigint)
returns bigint language sql stable security definer set search_path = public as $$
  select public.activity_league_of_category(md.category_id) from "Matchday" md where md.id = p_matchday
$$;

create or replace function public.activity_league_of_team(p_team bigint)
returns bigint language sql stable security definer set search_path = public as $$
  select public.activity_league_of_category(t.category_id) from "Team" t where t.id = p_team
$$;

create or replace function public.activity_team_name(p_team bigint)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select name from "Team" where id = p_team), 'Equipo')
$$;

create or replace function public.activity_role_label(p_role text)
returns text language sql immutable as $$
  select case p_role
    when 'SuperAdmin' then 'dueño'
    when 'Admin' then 'administrador'
    when 'Referi' then 'referí'
    when 'Coach' then 'coach'
    when 'Fotografo' then 'fotógrafo'
    else coalesce(lower(p_role), 'miembro') end
$$;

-- ---------------------------------------------------------------------------
-- Registrar un movimiento
-- ---------------------------------------------------------------------------

create or replace function public.log_activity(
  p_league bigint,
  p_action text,
  p_entity text,
  p_entity_id bigint,
  p_summary text,
  p_link text default null,
  p_merge_minutes integer default 10,
  p_summary_many text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user bigint;
  v_name text;
  v_id bigint;
  v_count integer;
begin
  if p_league is null or p_summary is null then
    return;
  end if;

  if auth.uid() is not null then
    select u.id, u.name into v_user, v_name from "User" u where u.auth_user_id = auth.uid() limit 1;
  end if;

  if p_merge_minutes > 0 then
    select id, count into v_id, v_count
    from "ActivityLog"
    where league_id = p_league
      and action = p_action
      and entity = p_entity
      and entity_id is not distinct from p_entity_id
      and actor_user_id is not distinct from v_user
      and updated_at > now() - make_interval(mins => p_merge_minutes)
    order by updated_at desc
    limit 1;

    if v_id is not null then
      update "ActivityLog"
      set count = v_count + 1,
          summary = case
            when p_summary_many is not null then
              replace(p_summary_many, '{n}', (v_count + 1)::text)
            else p_summary end,
          link = coalesce(p_link, link),
          updated_at = now()
      where id = v_id;
      return;
    end if;
  end if;

  insert into "ActivityLog" (league_id, actor_user_id, actor_name, action, entity, entity_id, summary, summary_many, link)
  values (
    p_league, v_user,
    coalesce(v_name, case when auth.uid() is null then 'Sistema' else 'Alguien' end),
    p_action, p_entity, p_entity_id, p_summary, p_summary_many, p_link
  );

  -- Limpieza ocasional: lo de más de 6 meses se va.
  if random() < 0.02 then
    delete from "ActivityLog" where updated_at < now() - interval '6 months';
  end if;
end $$;

-- Solo los disparadores las usan: nadie las puede llamar desde la app.
revoke all on function public.log_activity(bigint, text, text, bigint, text, text, integer, text) from public, anon, authenticated;
revoke all on function public.activity_league_of_category(bigint) from public, anon, authenticated;
revoke all on function public.activity_league_of_matchday(bigint) from public, anon, authenticated;
revoke all on function public.activity_league_of_team(bigint) from public, anon, authenticated;
revoke all on function public.activity_team_name(bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Partidos
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_match()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_league bigint;
  v_a text;
  v_b text;
  v_score text;
  v_vs text;
begin
  if tg_op = 'DELETE' then
    -- Borrados en cascada (al borrar una jornada o equipo) no se listan uno por uno.
    if pg_trigger_depth() > 1 then return old; end if;
    v_league := public.activity_league_of_matchday(old.matchday_id);
    v_vs := public.activity_team_name(old.local_team_id) || ' vs ' || public.activity_team_name(old.visit_team_id);
    perform public.log_activity(v_league, 'match.deleted', 'match', null, 'borró el partido ' || v_vs, null, 5, 'borró {n} partidos');
    return old;
  end if;

  if tg_op = 'INSERT' then
    -- Los partidos que se crean con la jornada ya los cuenta "creó la jornada".
    return new;
  end if;

  v_league := public.activity_league_of_matchday(new.matchday_id);
  v_a := public.activity_team_name(new.local_team_id);
  v_b := public.activity_team_name(new.visit_team_id);
  v_score := v_a || ' ' || coalesce(new.local_points, 0) || '–' || coalesce(new.visit_points, 0) || ' ' || v_b;
  v_vs := v_a || ' vs ' || v_b;

  if new.status is distinct from old.status then
    if new.status = 'Por aprobar' then
      perform public.log_activity(v_league, 'match.submitted', 'match', new.id, 'envió a aprobar ' || v_score, '/partido/' || new.id, 10);
    elsif new.status = 'Terminado' and old.status = 'Por aprobar' then
      perform public.log_activity(v_league, 'match.approved', 'match', new.id, 'aprobó ' || v_score, '/partido/' || new.id, 10);
    elsif new.status = 'Terminado' then
      perform public.log_activity(v_league, 'match.captured', 'match', new.id, 'capturó ' || v_score, '/partido/' || new.id, 10);
    elsif old.status = 'Terminado' then
      perform public.log_activity(v_league, 'match.reopened', 'match', new.id, 'reabrió ' || v_vs, '/partido/' || new.id, 10);
    end if;
  elsif new.status = 'Terminado'
    and (new.local_points is distinct from old.local_points or new.visit_points is distinct from old.visit_points) then
    perform public.log_activity(v_league, 'match.edited', 'match', new.id, 'corrigió el marcador: ' || v_score, '/partido/' || new.id, 10);
  end if;

  if new.date is distinct from old.date or new.hour is distinct from old.hour then
    perform public.log_activity(
      v_league, 'match.rescheduled', 'match', new.id,
      'cambió el horario de ' || v_vs || ' a ' || coalesce(to_char(new.date::date, 'DD/MM'), 'sin fecha') || coalesce(' ' || left(new.hour::text, 5), ''),
      '/partido/' || new.id, 10
    );
  end if;

  return new;
end $$;

drop trigger if exists activity_match on public."Match";
create trigger activity_match after insert or update or delete on public."Match"
  for each row execute function public.activity_on_match();

-- ---------------------------------------------------------------------------
-- Jornadas
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_matchday()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_league bigint;
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    v_league := public.activity_league_of_category(old.category_id);
    perform public.log_activity(v_league, 'matchday.deleted', 'matchday', old.id, 'borró la ' || coalesce(old.name, 'jornada'), null, 0);
    return old;
  end if;

  v_league := public.activity_league_of_category(new.category_id);

  if tg_op = 'INSERT' then
    perform public.log_activity(v_league, 'matchday.created', 'matchday', new.id, 'creó la ' || coalesce(new.name, 'jornada'), '/calendario', 0);
  elsif new.summary is distinct from old.summary and new.summary is not null then
    perform public.log_activity(
      v_league, 'matchday.chronicle', 'matchday', new.id,
      case when old.summary is null then 'publicó la crónica de la ' else 'editó la crónica de la ' end || coalesce(new.name, 'jornada'),
      '/results', 30
    );
  elsif new.name is distinct from old.name or new.date is distinct from old.date then
    perform public.log_activity(v_league, 'matchday.edited', 'matchday', new.id, 'editó la ' || coalesce(new.name, 'jornada'), '/calendario', 10);
  end if;
  return new;
end $$;

drop trigger if exists activity_matchday on public."Matchday";
create trigger activity_matchday after insert or update or delete on public."Matchday"
  for each row execute function public.activity_on_matchday();

-- ---------------------------------------------------------------------------
-- Equipos
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_team()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_league bigint;
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    v_league := public.activity_league_of_category(old.category_id);
    perform public.log_activity(v_league, 'team.deleted', 'team', null, 'borró el equipo ' || old.name, null, 5, 'borró {n} equipos');
    return old;
  end if;

  v_league := public.activity_league_of_category(new.category_id);

  if tg_op = 'INSERT' then
    perform public.log_activity(v_league, 'team.created', 'team', null, 'agregó el equipo ' || new.name, '/equipos/' || new.id, 10, 'agregó {n} equipos');
  elsif new.active is distinct from old.active then
    perform public.log_activity(
      v_league, case when new.active then 'team.reactivated' else 'team.deactivated' end, 'team', new.id,
      case when new.active then 'reactivó a ' else 'dio de baja a ' end || new.name, '/equipos/' || new.id, 0
    );
  elsif new.name is distinct from old.name then
    perform public.log_activity(v_league, 'team.renamed', 'team', new.id, 'renombró ' || old.name || ' a ' || new.name, '/equipos/' || new.id, 10);
  elsif new.primary_color is distinct from old.primary_color or new.logo_url is distinct from old.logo_url or new.division_id is distinct from old.division_id then
    perform public.log_activity(v_league, 'team.edited', 'team', new.id, 'editó a ' || new.name, '/equipos/' || new.id, 10);
  end if;
  return new;
end $$;

drop trigger if exists activity_team on public."Team";
create trigger activity_team after insert or update or delete on public."Team"
  for each row execute function public.activity_on_team();

-- ---------------------------------------------------------------------------
-- Jugadores (se agrupan por equipo)
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_player()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_league bigint;
  v_team text;
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    v_league := public.activity_league_of_team(old.team_id);
    v_team := public.activity_team_name(old.team_id);
    perform public.log_activity(v_league, 'player.deleted', 'player', old.team_id, 'borró a ' || old.name || ' de ' || v_team, '/equipos/' || old.team_id, 30, 'borró {n} jugadores de ' || v_team);
    return old;
  end if;

  v_league := public.activity_league_of_team(new.team_id);
  v_team := public.activity_team_name(new.team_id);

  if tg_op = 'INSERT' then
    perform public.log_activity(v_league, 'player.added', 'player', new.team_id, 'agregó a ' || new.name || ' a ' || v_team, '/equipos/' || new.team_id, 30, 'agregó {n} jugadores a ' || v_team);
  elsif new.active is distinct from old.active then
    perform public.log_activity(
      v_league, case when new.active then 'player.reactivated' else 'player.deactivated' end, 'player', new.team_id,
      case when new.active then 'reactivó a ' else 'dio de baja a ' end || new.name || ' (' || v_team || ')',
      '/equipos/' || new.team_id, 30,
      case when new.active then 'reactivó a {n} jugadores de ' else 'dio de baja a {n} jugadores de ' end || v_team
    );
  elsif new.team_id is distinct from old.team_id then
    perform public.log_activity(v_league, 'player.moved', 'player', new.id, 'cambió a ' || new.name || ' a ' || v_team, '/jugadores/' || new.id, 10);
  elsif new.name is distinct from old.name or new.number is distinct from old.number or new.position is distinct from old.position or new.image_url is distinct from old.image_url then
    perform public.log_activity(v_league, 'player.edited', 'player', new.team_id, 'editó a ' || new.name || ' (' || v_team || ')', '/equipos/' || new.team_id, 30, 'editó {n} jugadores de ' || v_team);
  end if;
  return new;
end $$;

drop trigger if exists activity_player on public."Player";
create trigger activity_player after insert or update or delete on public."Player"
  for each row execute function public.activity_on_player();

-- ---------------------------------------------------------------------------
-- Personas de la liga
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_member()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    select coalesce(name, email) into v_name from "User" where id = old.user_id;
    perform public.log_activity(old.league_id, 'member.removed', 'member', old.user_id, 'quitó a ' || coalesce(v_name, 'una persona') || ' de la liga', '/admin/usuarios', 0);
    return old;
  end if;

  select coalesce(name, email) into v_name from "User" where id = new.user_id;

  if tg_op = 'INSERT' then
    perform public.log_activity(new.league_id, 'member.added', 'member', new.user_id, 'agregó a ' || coalesce(v_name, 'una persona') || ' como ' || public.activity_role_label(new.role), '/admin/usuarios', 0);
  elsif new.role is distinct from old.role then
    perform public.log_activity(
      new.league_id, 'member.role', 'member', new.user_id,
      'cambió a ' || coalesce(v_name, 'una persona') || ' de ' || public.activity_role_label(old.role) || ' a ' || public.activity_role_label(new.role),
      '/admin/usuarios', 10
    );
  end if;
  return new;
end $$;

drop trigger if exists activity_member on public."League_User";
create trigger activity_member after insert or update or delete on public."League_User"
  for each row execute function public.activity_on_member();

-- ---------------------------------------------------------------------------
-- Temporadas
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_season()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.league_id, 'season.created', 'season', new.id, 'creó la temporada ' || coalesce(new.name, ''), '/admin/gestor', 0);
  elsif new.active is distinct from old.active and new.active then
    perform public.log_activity(new.league_id, 'season.activated', 'season', new.id, 'activó la temporada ' || coalesce(new.name, ''), '/admin/gestor', 10);
  elsif new.status is distinct from old.status then
    perform public.log_activity(new.league_id, 'season.status', 'season', new.id, 'cambió la temporada ' || coalesce(new.name, '') || ' a ' || coalesce(lower(new.status), 'otro estado'), '/admin/gestor', 10);
  end if;
  return new;
end $$;

drop trigger if exists activity_season on public."Season";
create trigger activity_season after insert or update on public."Season"
  for each row execute function public.activity_on_season();

-- ---------------------------------------------------------------------------
-- Configuración de la liga
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_league()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.name is distinct from old.name or new.image_url is distinct from old.image_url
     or new.primary_color is distinct from old.primary_color or new.theme is distinct from old.theme then
    perform public.log_activity(new.id, 'league.identity', 'league', new.id, 'actualizó la identidad de la liga', '/admin/configuracion', 30);
  end if;
  if new.tiebreaker_config is distinct from old.tiebreaker_config then
    perform public.log_activity(new.id, 'league.tiebreakers', 'league', new.id, 'cambió los criterios de desempate', '/admin/configuracion', 30);
  end if;
  if new.home_modules_config is distinct from old.home_modules_config then
    perform public.log_activity(new.id, 'league.home', 'league', new.id, 'cambió los módulos del Inicio', '/admin/configuracion', 30);
  end if;
  if new.stat_label_touchdown is distinct from old.stat_label_touchdown
     or new.stat_label_touchdown_pass is distinct from old.stat_label_touchdown_pass
     or new.stat_label_sacks is distinct from old.stat_label_sacks
     or new.stat_label_interceptions is distinct from old.stat_label_interceptions then
    perform public.log_activity(new.id, 'league.stats', 'league', new.id, 'renombró las estadísticas', '/admin/configuracion', 30);
  end if;
  return new;
end $$;

drop trigger if exists activity_league on public."League";
create trigger activity_league after update on public."League"
  for each row execute function public.activity_on_league();

-- ---------------------------------------------------------------------------
-- Reglamento y fotos del banner
-- ---------------------------------------------------------------------------

create or replace function public.activity_on_document()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.league_id, 'document.added', 'document', new.id, 'subió el documento ' || coalesce(new.name, ''), '/reglamento', 0);
    return new;
  end if;
  if pg_trigger_depth() > 1 then return old; end if;
  perform public.log_activity(old.league_id, 'document.deleted', 'document', old.id, 'borró el documento ' || coalesce(old.name, ''), '/reglamento', 0);
  return old;
end $$;

drop trigger if exists activity_document on public."Document";
create trigger activity_document after insert or delete on public."Document"
  for each row execute function public.activity_on_document();

create or replace function public.activity_on_hero()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(new.league_id, 'hero.added', 'hero', null, 'agregó una foto al banner del Inicio', '/admin/configuracion', 10, 'agregó {n} fotos al banner del Inicio');
    return new;
  end if;
  if pg_trigger_depth() > 1 then return old; end if;
  perform public.log_activity(old.league_id, 'hero.deleted', 'hero', null, 'quitó una foto del banner del Inicio', '/admin/configuracion', 10, 'quitó {n} fotos del banner del Inicio');
  return old;
end $$;

drop trigger if exists activity_hero on public."LeagueHeroImage";
create trigger activity_hero after insert or delete on public."LeagueHeroImage"
  for each row execute function public.activity_on_hero();

-- Para que el Panel se actualice solo cuando alguien más hace algo.
do $$
begin
  alter publication supabase_realtime add table public."ActivityLog";
exception when duplicate_object or undefined_object then null;
end $$;
