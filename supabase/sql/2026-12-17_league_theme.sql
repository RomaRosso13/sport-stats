-- Mejoras · B1.1 — Identidad de la liga
-- Guarda en una sola columna (jsonb) lo que el admin elige en
-- Configuración → Identidad: color de apoyo, color de victoria, fondo,
-- letra de títulos, esquinas, forma del logo, versión del logo en una
-- tinta, foto de portada, estilo de números y diseño del Inicio.
-- Una liga con theme = null se ve exactamente como antes.
--
-- Correr una sola vez en Supabase → SQL Editor.

alter table public."League" add column if not exists theme jsonb;

comment on column public."League".theme is
  'Identidad de la liga (ver src/utils/leagueTheme.ts): secondary_color, victory_color, background, heading_font, corners, logo_shape, logo_mono_url, cover_url, number_style, home_layout';
