-- ==========================================================================
-- Mejoras · E5 — Seguridad e índices (arreglo)
-- --------------------------------------------------------------------------
-- Basado en la auditoría del 2026-12-17 (2026-12-17_e5_auditoria.sql).
-- Todo va en una transacción: si algo falla, no se aplica nada.
--
--  1. Funciones auxiliares (sin recursión entre políticas de User y League_User)
--  2. search_path fijo en las funciones SECURITY DEFINER que ya existían
--  3. User: nadie ve correos ajenos (antes: cualquiera sin sesión los leía)
--  4. League_User: lectura limitada + un Admin ya no puede hacerse SuperAdmin
--  5. Funciones públicas: coaches por liga, buscar usuario por correo (admins)
--  6. Franchise: RLS estaba DESACTIVADO (cualquiera podía escribir)
--  7. Storage: solo subir; nadie puede borrar ni reemplazar imágenes ajenas
--  8. Permisos: el rol anónimo ya no tiene permisos de escritura
--  9. Índices para las llaves foráneas (Player, Match, Team… se leían completas)
--
-- Después de correrlo, publica la versión de la app que usa
-- league_coaches() y find_user_by_email() (van juntas).
-- ==========================================================================

begin;

-- --------------------------------------------------------------------------
-- 1. Funciones auxiliares
-- --------------------------------------------------------------------------

-- Id interno (tabla User) de quien hace la consulta. SECURITY DEFINER para que
-- las políticas puedan usarlo sin pasar por la RLS de User (evita recursión).
create or replace function public.app_user_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select u.id::bigint from public."User" u where u.auth_user_id = auth.uid() limit 1
$$;

-- ¿Quien consulta es Admin de alguna liga donde está ese usuario?
create or replace function public.can_see_user(p_user bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public."League_User" lu
    where lu.user_id = p_user and public.is_league_admin(lu.league_id::bigint)
  )
$$;

revoke execute on function public.app_user_id() from public, anon;
revoke execute on function public.can_see_user(bigint) from public, anon;
grant execute on function public.app_user_id() to authenticated;
grant execute on function public.can_see_user(bigint) to authenticated;

-- --------------------------------------------------------------------------
-- 2. search_path fijo en las funciones SECURITY DEFINER existentes
--    (sin él, alguien podría "suplantar" tablas con otro esquema)
-- --------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and p.proname in ('is_league_admin', 'is_league_photographer', 'is_league_staff',
                        'is_superadmin', 'is_team_coach_or_admin')
  loop
    execute format('alter function %s set search_path = public', f.sig);
  end loop;
end $$;

-- --------------------------------------------------------------------------
-- 3. User
-- --------------------------------------------------------------------------
drop policy if exists "public read" on public."User";
drop policy if exists user_select_visible on public."User";

-- Tu propia fila, las de los miembros de las ligas que administras, o todas si
-- eres SuperAdmin. Sin sesión: nada. Nadie escribe desde la app (las Edge
-- Functions usan la service_role y no pasan por aquí).
create policy user_select_visible on public."User"
  for select to authenticated
  using (
    auth_user_id = auth.uid()
    or public.is_superadmin()
    or public.can_see_user(id::bigint)
  );

-- --------------------------------------------------------------------------
-- 4. League_User
-- --------------------------------------------------------------------------
drop policy if exists "public read" on public."League_User";
drop policy if exists league_user_select on public."League_User";
drop policy if exists league_user_insert on public."League_User";
drop policy if exists league_user_update on public."League_User";
drop policy if exists league_user_delete on public."League_User";

create policy league_user_select on public."League_User"
  for select to authenticated
  using (
    user_id::bigint = public.app_user_id()
    or public.is_league_admin(league_id::bigint)
    or public.is_superadmin()
  );

-- Un Admin agrega/edita/quita miembros de SU liga, pero nunca crea, toca ni
-- borra un SuperAdmin (antes un Admin podía ascenderse a SuperAdmin y con
-- eso controlar todas las ligas). Solo un SuperAdmin maneja SuperAdmins.
create policy league_user_insert on public."League_User"
  for insert to authenticated
  with check (
    public.is_superadmin()
    or (public.is_league_admin(league_id::bigint) and lower(role::text) not in ('superadmin', 'owner'))
  );

create policy league_user_update on public."League_User"
  for update to authenticated
  using (
    public.is_superadmin()
    or (public.is_league_admin(league_id::bigint) and lower(role::text) not in ('superadmin', 'owner'))
  )
  with check (
    public.is_superadmin()
    or (public.is_league_admin(league_id::bigint) and lower(role::text) not in ('superadmin', 'owner'))
  );

create policy league_user_delete on public."League_User"
  for delete to authenticated
  using (
    public.is_superadmin()
    or (public.is_league_admin(league_id::bigint) and lower(role::text) not in ('superadmin', 'owner'))
  );

-- --------------------------------------------------------------------------
-- 5. Funciones que la app llama (reemplazan lecturas directas de User)
-- --------------------------------------------------------------------------

-- Coaches de una liga con sus equipos: solo nombre, sin correo. Lo usan las
-- páginas públicas Equipos y Perfil de equipo.
create or replace function public.league_coaches(p_league bigint)
returns table (team_id bigint, user_id bigint, name text)
language sql
stable
security definer
set search_path = public
as $$
  select lut.team_id::bigint, u.id::bigint, u.name::text
  from public."League_User" lu
  join public."League_User_Team" lut on lut.league_user_id = lu.id
  join public."User" u on u.id = lu.user_id
  where lu.league_id = p_league
    and lower(lu.role::text) = 'coach'
$$;

revoke execute on function public.league_coaches(bigint) from public;
grant execute on function public.league_coaches(bigint) to anon, authenticated;

-- Buscar una cuenta existente por correo para agregarla a una liga. Solo
-- Admin de esa liga o SuperAdmin; busca correo exacto (sin comodines).
create or replace function public.find_user_by_email(p_email text, p_league bigint)
returns table (id bigint, name text, email text, auth_user_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.is_superadmin() or public.is_league_admin(p_league)) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  return query
    select u.id::bigint, u.name::text, u.email::text, u.auth_user_id::uuid
    from public."User" u
    where lower(u.email) = lower(trim(p_email))
    limit 1;
end
$$;

revoke execute on function public.find_user_by_email(text, bigint) from public, anon;
grant execute on function public.find_user_by_email(text, bigint) to authenticated;

-- --------------------------------------------------------------------------
-- 6. Franchise: activar RLS
-- --------------------------------------------------------------------------
alter table public."Franchise" enable row level security;

drop policy if exists franchise_public_read on public."Franchise";
drop policy if exists franchise_insert on public."Franchise";
drop policy if exists franchise_update on public."Franchise";
drop policy if exists franchise_delete on public."Franchise";

create policy franchise_public_read on public."Franchise"
  for select using (true);
create policy franchise_insert on public."Franchise"
  for insert to authenticated with check (public.is_league_admin(league_id::bigint));
create policy franchise_update on public."Franchise"
  for update to authenticated
  using (public.is_league_admin(league_id::bigint))
  with check (public.is_league_admin(league_id::bigint));
create policy franchise_delete on public."Franchise"
  for delete to authenticated using (public.is_league_admin(league_id::bigint));

-- --------------------------------------------------------------------------
-- 7. Storage
-- --------------------------------------------------------------------------
-- La app solo sube archivos nuevos (nombre único) y nunca borra ni reemplaza.
-- Antes cualquier usuario con sesión podía borrar o sobrescribir CUALQUIER
-- imagen (logos, fotos, portadas de todas las ligas).
drop policy if exists "Actualización de archivos en images para autenticados" on storage.objects;
drop policy if exists "Allow authenticated update in images" on storage.objects;
drop policy if exists "Allow authenticated upload to images" on storage.objects;
drop policy if exists "Eliminación de archivos en images para autenticados" on storage.objects;
drop policy if exists "Subida de archivos en images para autenticados" on storage.objects;
drop policy if exists "Authenticated upload for documents" on storage.objects;
drop policy if exists images_insert_members on storage.objects;
drop policy if exists documents_insert_admins on storage.objects;

-- Imágenes: cualquier cuenta de la app (todas las crea un admin).
create policy images_insert_members on storage.objects
  for insert to authenticated
  with check (bucket_id = 'images' and public.app_user_id() is not null);

-- Documentos (reglamento): solo Admin de alguna liga o SuperAdmin.
create policy documents_insert_admins on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (
      public.is_superadmin()
      or exists (
        select 1 from public."League_User" lu
        where lu.user_id::bigint = public.app_user_id()
          and lower(lu.role::text) in ('admin', 'superadmin', 'owner')
      )
    )
  );

-- Tamaño y tipo de archivo
update storage.buckets
  set file_size_limit = 10485760,               -- 10 MB
      allowed_mime_types = array['image/*']
  where id in ('images', 'league');
update storage.buckets
  set file_size_limit = 26214400,               -- 25 MB
      allowed_mime_types = array['application/pdf']
  where id = 'documents';

-- --------------------------------------------------------------------------
-- 8. Permisos: el visitante sin sesión solo lee
-- --------------------------------------------------------------------------
-- La RLS ya bloqueaba casi todo, pero así una tabla con RLS apagada (como
-- Franchise) no vuelve a quedar abierta para cualquiera.
revoke insert, update, delete, truncate, trigger, references
  on all tables in schema public from anon;
revoke truncate, trigger, references
  on all tables in schema public from authenticated;

-- Tablas nuevas tampoco nacen con escritura para anon.
alter default privileges in schema public
  revoke insert, update, delete, truncate, trigger, references on tables from anon;

-- --------------------------------------------------------------------------
-- 9. Índices
-- --------------------------------------------------------------------------
create index if not exists idx_player_team_id          on public."Player" (team_id);
create index if not exists idx_team_category_id        on public."Team" (category_id);
create index if not exists idx_team_division_id        on public."Team" (division_id);
create index if not exists idx_match_matchday_id       on public."Match" (matchday_id);
create index if not exists idx_match_local_team_id     on public."Match" (local_team_id);
create index if not exists idx_match_visit_team_id     on public."Match" (visit_team_id);
create index if not exists idx_match_field_id          on public."Match" (field_id);
create index if not exists idx_match_branch_id         on public."Match" (branch_id);
create index if not exists idx_match_submitted_by      on public."Match" (submitted_by);
create index if not exists idx_indstats_match_id       on public."IndividualStats" (match_id);
create index if not exists idx_indstats_player_id      on public."IndividualStats" (player_id);
create index if not exists idx_indstats_team_id        on public."IndividualStats" (team_id);
create index if not exists idx_indstats_category_id    on public."IndividualStats" (category_id);
create index if not exists idx_matchday_category_id    on public."Matchday" (category_id);
create index if not exists idx_category_season_id      on public."Category" (season_id);
create index if not exists idx_season_league_id        on public."Season" (league_id);
create index if not exists idx_division_category_id    on public."Division" (category_id);
create index if not exists idx_field_branch_id         on public."Field" (branch_id);
create index if not exists idx_branch_league_id        on public."Branch" (league_id);
create index if not exists idx_document_league_id      on public."Document" (league_id);
create index if not exists idx_franchise_league_id     on public."Franchise" (league_id);
create index if not exists idx_league_user_user_id     on public."League_User" (user_id);
create index if not exists idx_league_user_league_id   on public."League_User" (league_id);
create index if not exists idx_matchattendance_team_id on public."MatchAttendance" (team_id);
create index if not exists idx_activitylog_actor       on public."ActivityLog" (actor_user_id);

-- User.auth_user_id y League.slug: únicos si los datos lo permiten; si hay
-- duplicados, índice normal (y aviso para revisarlos).
do $$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'idx_user_auth_user_id') then
    if exists (select auth_user_id from public."User" where auth_user_id is not null group by auth_user_id having count(*) > 1) then
      raise notice 'User.auth_user_id tiene duplicados: se crea índice NO único. Revísalos.';
      create index idx_user_auth_user_id on public."User" (auth_user_id);
    else
      create unique index idx_user_auth_user_id on public."User" (auth_user_id);
    end if;
  end if;

  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'idx_league_slug') then
    if exists (select slug from public."League" group by slug having count(*) > 1) then
      raise notice 'League.slug tiene duplicados: se crea índice NO único. Revísalos.';
      create index idx_league_slug on public."League" (slug);
    else
      create unique index idx_league_slug on public."League" (slug);
    end if;
  end if;
end $$;

commit;
