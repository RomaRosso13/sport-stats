import { useState } from "react"
import { SectionHeader, Segmented } from "../../components/ui"
import { ScoreLine } from "../../components/match/ScoreLine"
import type { ScoreLineMatch } from "../../components/match/ScoreLine"
import { DateRail } from "../../components/match/DateRail"
import { TeamStripe, TeamStripeList } from "../../components/team/TeamStripe"
import { Dorsal, DorsalGrid } from "../../components/player/Dorsal"

/**
 * Fase 2 del rediseño: componentes sin cards con casos raros a propósito
 * (nombres larguísimos, equipos sin color ni logo, colores muy claros,
 * empates, partidos por aprobar, jugadores sin número...).
 */

const T = {
  halcones: { id: 1, name: "Halcones", primary_color: "#2563EB" },
  coyotes: { id: 2, name: "Coyotes", primary_color: "#7E22CE" },
  jaguares: { id: 3, name: "Jaguares", primary_color: "#15803D" },
  toros: { id: 4, name: "Toros", primary_color: "#B91C1C" },
  largo: { id: 5, name: "Club Deportivo Halcones Dorados de Monterrey", primary_color: "#A16207" },
  sinColor: { id: 6, name: "Equipo Sin Color", primary_color: null },
  claro: { id: 7, name: "Canarios", primary_color: "#FDE047" },
  oscuro: { id: 8, name: "Panteras", primary_color: "#1F2937" },
}

const base = { branch: { name: "Deportiva Norte" }, field: { name: "Campo 1" }, date: "2026-12-14" }
const M: ScoreLineMatch[] = [
  { ...base, id: 1, status: "Terminado", local_team: T.halcones, visit_team: T.coyotes, local_points: 28, visit_points: 14, hour: "14:30:00" },
  { ...base, id: 2, status: "Pendiente", local_team: T.jaguares, visit_team: T.toros, local_points: 7, visit_points: 13, hour: "16:00:00" },
  { ...base, id: 3, status: "Por aprobar", local_team: T.largo, visit_team: T.sinColor, local_points: 21, visit_points: 20, hour: "16:00:00", field: { name: "Campo 3" } },
  { ...base, id: 4, status: "Terminado", local_team: T.claro, visit_team: T.oscuro, local_points: 14, visit_points: 14, hour: "17:30:00" },
  { ...base, id: 5, status: "Pendiente", local_team: T.oscuro, visit_team: T.halcones, local_points: null, visit_points: null, hour: "19:00:00", branch: null },
  { ...base, id: 6, status: "Terminado", type: "Final", local_team: T.halcones, visit_team: T.toros, local_points: 31, visit_points: 24, hour: "18:00:00" },
]

export default function PlaygroundEntities() {
  const [open, setOpen] = useState<number | null>(1)
  const [width, setWidth] = useState<"Completo" | "Mediano" | "Celular">("Completo")
  const maxW = width === "Completo" ? "100%" : width === "Mediano" ? "620px" : "360px"

  return (
    <>
      <section style={{ marginTop: 64 }}>
        <SectionHeader
          title="Marcador en línea + riel de fecha"
          eyebrow="ScoreLine · DateRail"
          action={<Segmented label="Ancho de prueba" options={["Completo", "Mediano", "Celular"]} value={width} onChange={setWidth} />}
        />
        <div style={{ maxWidth: maxW, transition: "max-width .5s var(--ease-out)" }}>
          <DateRail date="2026-12-14" caption="Jornada 9">
            <ScoreLine match={M[0]} to="/_ui" index={0} mvpName="J. Ramírez" />
            <ScoreLine match={M[1]} to="/_ui" index={1} live />
            <ScoreLine match={M[2]} to="/_ui" index={2} />
            <ScoreLine match={M[3]} to="/_ui" index={3} />
            <ScoreLine match={M[4]} to="/_ui" index={4} winProb={{ local: 35, visit: 65 }} />
            <ScoreLine match={M[5]} to="/_ui" index={5} championId={1} />
          </DateRail>
        </div>

        <div style={{ display: "flex", gap: 32, flexWrap: "wrap", marginTop: 32 }}>
          <div style={{ flex: "1 1 360px" }}>
            <SectionHeader as="h3" title="Calendario de Halcones (size sm + resultFor)" />
            <ScoreLine match={M[0]} size="sm" resultFor={1} to="/_ui" index={0} />
            <ScoreLine match={M[5]} size="sm" resultFor={1} to="/_ui" index={1} />
            <ScoreLine match={M[4]} size="sm" resultFor={1} to="/_ui" index={2} showLogos={false} />
          </div>
          <div style={{ flex: "0 1 300px" }}>
            <SectionHeader as="h3" title="Playoffs (stacked)" />
            <ScoreLine match={M[5]} layout="stacked" size="sm" championId={1} to="/_ui" />
            <ScoreLine match={M[4]} layout="stacked" size="sm" to={null} />
          </div>
        </div>

        <div style={{ marginTop: 24 }}>
          <DateRail date={null} caption="Sin fecha" compact>
            <ScoreLine match={M[4]} size="sm" to={null} />
          </DateRail>
        </div>
      </section>

      <section style={{ marginTop: 64 }}>
        <SectionHeader title="Franjas de color" eyebrow="TeamStripe" />
        <TeamStripeList>
          {Object.values(T).map((t, i) => (
            <TeamStripe
              key={t.id}
              team={t}
              index={i}
              tag={`VARONIL · ${i + 1}º · ${7 - i}–${i + 1}`}
              open={open === t.id}
              onToggle={() => setOpen(open === t.id ? null : t.id)}
              stats={[
                { label: "Récord", value: `${7 - i}–${i + 1}` },
                { label: "Puntos a favor", value: 212 - i * 11 },
                { label: "Coach", value: i === 2 ? "Sin asignar" : "R. Treviño" },
              ]}
              to="/_ui"
            />
          ))}
          <TeamStripe team={{ id: 99, name: "Solo enlace, sin abrir" }} to="/_ui" tag="MIXTO" index={9} />
        </TeamStripeList>
      </section>

      <section style={{ marginTop: 64 }}>
        <SectionHeader title="Dorsales" eyebrow="Dorsal" />
        <DorsalGrid min={240}>
          <Dorsal lead number={7} name="L. Ortega" detail="Águilas" color="#A16207" stat={{ value: 14, label: "Touchdowns" }} badge="Líder" index={0} />
          <Dorsal lead number={12} name="J. Ramírez" detail="Halcones" color="#2563EB" stat={{ value: 22, label: "Pases de TD" }} badge="Líder" index={1} />
          <Dorsal number={90} name="M. Cruz" detail="Canarios" color="#FDE047" stat={{ value: 9, label: "Sacks" }} to="/_ui" index={2} />
          <Dorsal number={1} name="B. Torres" detail="Panteras" color="#1F2937" stat={{ value: 6, label: "Intercepciones" }} to="/_ui" index={3} />
        </DorsalGrid>

        <SectionHeader as="h3" title="Roster (sin número, sin color, nombre largo)" className="" />
        <DorsalGrid>
          <Dorsal number={12} name="J. Ramírez" detail="QB · Capitán" color="#2563EB" to="/_ui" index={0} />
          <Dorsal number={88} name="Oswaldo Alejandro Lara de la Garza" detail="WR" color="#2563EB" to="/_ui" index={1} />
          <Dorsal number={null} name="K. Ibarra" detail="RB" color="#2563EB" to="/_ui" index={2} />
          <Dorsal number={5} name="Sin color" detail="DB" to="/_ui" index={3} />
          <Dorsal number={100} name="Tres dígitos" detail="LB" color="#BE185D" to="/_ui" index={4} />
          <Dorsal number={21} name="Jugador más completo" detail="Halcones" color="#2563EB" size="lg" to="/_ui" index={5}>
            <span className="fs-pill" style={{ height: 28 }}>TD #2</span>
            <span className="fs-pill" style={{ height: 28 }}>Sacks #4</span>
          </Dorsal>
        </DorsalGrid>
      </section>
    </>
  )
}
