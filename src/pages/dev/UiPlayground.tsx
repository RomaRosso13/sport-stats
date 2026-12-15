import { useState } from "react"
import { Button, Field, PillGroup, SectionHeader, Segmented, Stepper, Toggle } from "../../components/ui"
import ThemeToggle from "../../components/common/ThemeToggle"
import { useInView } from "../../hooks/useInView"
import { useCountUp } from "../../hooks/useCountUp"
import { useReplayAnimation } from "../../hooks/useReplayAnimation"
import PlaygroundEntities from "./PlaygroundEntities"

/**
 * Página de prueba del rediseño 2027 (solo existe en `npm run dev`, ruta /_ui).
 * Sirve para revisar los controles base en claro/oscuro, con el acento de la
 * liga y con animaciones reducidas antes de usarlos en las páginas reales.
 */
const CATS = ["Todas", "Varonil", "Femenil", "Mixto"] as const
const TEAMS = [
  { name: "Halcones", cat: "Varonil", pts: 212 },
  { name: "Lobos", cat: "Varonil", pts: 188 },
  { name: "Valkirias", cat: "Femenil", pts: 164 },
  { name: "Gacelas", cat: "Femenil", pts: 131 },
  { name: "Mantis", cat: "Mixto", pts: 150 },
]

function CountTile({ label, value }: { label: string; value: number }) {
  const [ref, inView] = useInView<HTMLDivElement>()
  const n = useCountUp(value, { enabled: inView })
  return (
    <div ref={ref} className={`fs-reveal ${inView ? "is-in" : ""}`}>
      <div className="fs-num" style={{ fontSize: 56, lineHeight: 1 }}>{n}</div>
      <div style={{ fontSize: 13, color: "var(--muted)" }}>{label}</div>
    </div>
  )
}

export default function UiPlayground() {
  const [cat, setCat] = useState<(typeof CATS)[number]>("Todas")
  const [status, setStatus] = useState<"Por jugar" | "En juego" | "Final">("En juego")
  const [visible, setVisible] = useState(true)
  const [score, setScore] = useState(7)
  const [chronicle, setChronicle] = useState("")
  const replay = useReplayAnimation(cat)
  const list = TEAMS.filter(t => cat === "Todas" || t.cat === cat)

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 24px 80px", textAlign: "left" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 16, flexWrap: "wrap" }}>
        <div>
          <div className="fs-eyebrow">Rediseño 2027 · Fase 1</div>
          <h1 className="fs-display" style={{ fontSize: "var(--fs-display)", margin: "8px 0 0" }}>
            <span className="fs-mask"><span>Controles</span></span>
            <span className="fs-mask"><span style={{ ["--delay" as string]: "120ms", color: "var(--accent)" }}>base.</span></span>
          </h1>
        </div>
        <ThemeToggle />
      </div>

      <section style={{ marginTop: 48 }}>
        <SectionHeader title="Botones" eyebrow="Button" />
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <Button>Sólido</Button>
          <Button variant="accent" arrow>Acento</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Peligro</Button>
          <Button size="sm">Chico</Button>
          <Button size="lg" variant="accent">Grande</Button>
          <Button to="/" variant="ghost" arrow>Link interno</Button>
          <Button disabled>Deshabilitado</Button>
          <span style={{ background: "var(--inverse-bg)", padding: 12, borderRadius: 20 }}><Button variant="light">Sobre oscuro</Button></span>
        </div>
      </section>

      <section style={{ marginTop: 48 }}>
        <SectionHeader title="Filtros y segmentos" eyebrow="Pill · Segmented" action={<a className="fs-underline" href="#">Acción</a>} />
        <PillGroup label="Categoría" options={CATS} value={cat} onChange={setCat} />
        <ul style={{ listStyle: "none", padding: 0, margin: "16px 0 24px", borderTop: "1px solid var(--line)" }}>
          {list.map((t, i) => (
            <li key={t.name} className={replay} style={{ ["--i" as string]: i, padding: "12px 4px", borderBottom: "1px solid var(--line)", display: "flex", justifyContent: "space-between" }}>
              <b>{t.name}</b><span className="fs-num">{t.pts}</span>
            </li>
          ))}
        </ul>
        <Segmented label="Estado del partido" options={["Por jugar", "En juego", "Final"]} value={status} onChange={setStatus} />
      </section>

      <section style={{ marginTop: 48 }}>
        <SectionHeader title="Interruptores y contadores" eyebrow="Toggle · Stepper" />
        <div style={{ display: "flex", gap: 32, flexWrap: "wrap", alignItems: "center" }}>
          <Toggle label="Mostrar en inicio" checked={visible} onChange={setVisible} />
          <Toggle ariaLabel="Presente" checked={visible} onChange={setVisible} color="#15803D" />
          <Stepper label="puntos de Jaguares" value={score} onChange={setScore} size="lg" />
          <Stepper label="touchdowns" value={score} onChange={setScore} size="sm" />
        </div>
      </section>

      <section style={{ marginTop: 48 }}>
        <SectionHeader title="Campos" eyebrow="Field" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 16 }}>
          <Field label="Nombre del equipo" placeholder="Halcones" hint="Como aparecerá en la tabla" />
          <Field label="Correo" type="email" defaultValue="correo-invalido" error="Escribe un correo válido" />
          <Field as="select" label="Sede" defaultValue="norte">
            <option value="norte">Deportiva Norte</option>
            <option value="central">Parque Central</option>
          </Field>
          <Field as="textarea" label="Crónica" rows={3} value={chronicle} onChange={e => setChronicle(e.target.value)} placeholder="Escribe o genera con IA…" />
        </div>
      </section>

      <section style={{ marginTop: 48 }}>
        <SectionHeader title="Números que cuentan al aparecer" eyebrow="useInView · useCountUp" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 16 }}>
          <CountTile label="puntos anotados" value={142} />
          <CountTile label="touchdowns" value={19} />
          <CountTile label="sacks" value={7} />
          <CountTile label="intercepciones" value={6} />
        </div>
        <p style={{ marginTop: 24, display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: 700, letterSpacing: ".08em" }}>
          <span className="fs-live" style={{ width: 9, height: 9, background: "var(--accent)" }} /> EN VIVO
        </p>
      </section>

      <PlaygroundEntities />
    </main>
  )
}
