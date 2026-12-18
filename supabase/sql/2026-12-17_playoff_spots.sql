-- ==========================================================================
-- Mejoras · C2 — ¿Qué necesita mi equipo?
-- Cuántos equipos clasifican a playoffs en cada categoría (por división si
-- la categoría tiene divisiones). Vacío = la sección no se muestra.
-- La edita el admin desde Gestor de temporada → editar categoría (usa la
-- política de actualización de Category que ya existe).
-- ==========================================================================
alter table public."Category"
  add column if not exists playoff_spots smallint check (playoff_spots is null or playoff_spots between 1 and 32);
