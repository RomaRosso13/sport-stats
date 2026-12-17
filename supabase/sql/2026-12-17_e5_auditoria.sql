-- ==========================================================================
-- Mejoras · E5 — Auditoría de seguridad e índices (SOLO LECTURA)
-- --------------------------------------------------------------------------
-- No cambia nada. Córrelo en Supabase › SQL Editor y copia el resultado
-- completo (o "Export › CSV") para revisarlo.
-- Columnas: seccion | objeto | detalle
-- ==========================================================================

with
tablas as (
  select c.oid, c.relname as tabla, c.relrowsecurity as rls, c.relforcerowsecurity as rls_forzado
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
),
resultado as (
  -- 1) RLS activado o no por tabla
  select 1 as orden, '1 RLS' as seccion, tabla as objeto,
         case when rls then 'activado' else '⚠️ DESACTIVADO' end
           || case when rls_forzado then ' (forzado)' else '' end as detalle
  from tablas

  union all
  -- 2) Políticas de cada tabla
  select 2, '2 Politica', p.tablename || ' · ' || p.policyname,
         p.cmd || ' | roles=' || array_to_string(p.roles, ',')
           || ' | ' || p.permissive
           || ' | using=' || coalesce(p.qual, '—')
           || ' | check=' || coalesce(p.with_check, '—')
  from pg_policies p
  where p.schemaname = 'public'

  union all
  -- 3) Permisos (GRANT) de anon y authenticated por tabla
  select 3, '3 Permisos', g.table_name || ' · ' || g.grantee,
         string_agg(g.privilege_type, ',' order by g.privilege_type)
  from information_schema.role_table_grants g
  where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated')
  group by g.table_name, g.grantee

  union all
  -- 3b) Permisos por columna (si alguna vez se limitaron columnas)
  select 3, '3b Permisos columna', c.table_name || '.' || c.column_name || ' · ' || c.grantee,
         string_agg(c.privilege_type, ',' order by c.privilege_type)
  from information_schema.column_privileges c
  where c.table_schema = 'public' and c.grantee in ('anon', 'authenticated')
    and not exists (
      select 1 from information_schema.role_table_grants t
      where t.table_schema = c.table_schema and t.table_name = c.table_name
        and t.grantee = c.grantee and t.privilege_type = c.privilege_type)
  group by c.table_name, c.column_name, c.grantee

  union all
  -- 4) Funciones del esquema public: security definer y quién puede ejecutarlas
  select 4, '4 Funcion', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         case when p.prosecdef then 'SECURITY DEFINER' else 'invoker' end
           || ' | anon=' || has_function_privilege('anon', p.oid, 'execute')
           || ' | authenticated=' || has_function_privilege('authenticated', p.oid, 'execute')
           || ' | search_path=' || coalesce(array_to_string(p.proconfig, ';'), '—')
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prokind = 'f'

  union all
  -- 5) Vistas del esquema public (pueden saltarse RLS)
  select 5, '5 Vista', c.relname,
         coalesce(array_to_string(c.reloptions, ','), 'sin opciones (corre con permisos del dueño)')
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')

  union all
  -- 6) Buckets de Storage
  select 6, '6 Bucket', b.id,
         case when b.public then 'público' else 'privado' end
           || ' | limite=' || coalesce(b.file_size_limit::text, '—')
           || ' | tipos=' || coalesce(array_to_string(b.allowed_mime_types, ','), '—')
  from storage.buckets b

  union all
  -- 7) Políticas de Storage
  select 7, '7 Politica storage', p.policyname,
         p.cmd || ' | roles=' || array_to_string(p.roles, ',')
           || ' | using=' || coalesce(p.qual, '—')
           || ' | check=' || coalesce(p.with_check, '—')
  from pg_policies p
  where p.schemaname = 'storage' and p.tablename = 'objects'

  union all
  -- 8) Llaves foráneas sin índice (consultas y borrados lentos)
  select 8, '8 FK sin indice', cl.relname || '(' || a.attname || ')',
         '→ ' || ref.relname
  from pg_constraint con
  join pg_class cl on cl.oid = con.conrelid
  join pg_namespace n on n.oid = cl.relnamespace
  join pg_class ref on ref.oid = con.confrelid
  join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
  where con.contype = 'f' and n.nspname = 'public' and array_length(con.conkey, 1) = 1
    and not exists (
      select 1 from pg_index i
      where i.indrelid = con.conrelid and i.indkey[0] = con.conkey[1])

  union all
  -- 9) Índices que ya existen
  select 9, '9 Indice', i.tablename || ' · ' || i.indexname, i.indexdef
  from pg_indexes i
  where i.schemaname = 'public'

  union all
  -- 10) Uso de tablas: lecturas completas vs por índice, filas y tamaño
  select 10, '10 Uso', s.relname,
         'filas=' || s.n_live_tup
           || ' | seq_scan=' || s.seq_scan
           || ' | idx_scan=' || coalesce(s.idx_scan, 0)
           || ' | tamaño=' || pg_size_pretty(pg_total_relation_size(s.relid))
  from pg_stat_user_tables s
  where s.schemaname = 'public'

  union all
  -- 11) Triggers del esquema public
  select 11, '11 Trigger', t.event_object_table || ' · ' || t.trigger_name,
         t.action_timing || ' ' || string_agg(t.event_manipulation, '/') || ' → ' || t.action_statement
  from information_schema.triggers t
  where t.trigger_schema = 'public'
  group by t.event_object_table, t.trigger_name, t.action_timing, t.action_statement
)
select seccion, objeto, detalle
from resultado
order by orden, objeto;
