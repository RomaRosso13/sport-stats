import { createContext, useCallback, useContext, useEffect, useState } from "react"
import { reapplyAccentColor } from "../utils/applyAccentColor"
import { reapplyLeagueTheme } from "../utils/leagueTheme"

const ThemeContext = createContext(null)

// Mejoras · B1.1: solo se guarda lo que el visitante elige con el botón.
// Sin elección propia manda la liga (fondo "Tinta" = oscuro) y, si no, el
// sistema. La clave vieja se guardaba siempre; solo cuenta como elección
// cuando no coincide con el sistema (o sea, que alguien la cambió a mano).
const CHOICE_KEY = "flagstats-theme-choice"
const LEGACY_KEY = "flagstats-theme"

type Mode = "light" | "dark"

function systemTheme(): Mode {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

function readChoice(): Mode | null {
  try {
    const stored = localStorage.getItem(CHOICE_KEY)
    if (stored === "light" || stored === "dark") return stored
    const legacy = localStorage.getItem(LEGACY_KEY)
    if ((legacy === "light" || legacy === "dark") && legacy !== systemTheme()) return legacy
  } catch { /* sin almacenamiento */ }
  return null
}

export function ThemeProvider({ children }) {
  const [choice, setChoice] = useState<Mode | null>(readChoice)
  const [leagueDefault, setLeagueDefault] = useState<Mode | null>(null)
  const [system, setSystem] = useState<Mode>(systemTheme)
  const theme: Mode = choice ?? leagueDefault ?? system

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => setSystem(mq.matches ? "dark" : "light")
    mq.addEventListener?.("change", onChange)
    return () => mq.removeEventListener?.("change", onChange)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme)
    reapplyAccentColor()
    reapplyLeagueTheme()
  }, [theme])

  function toggleTheme() {
    const next: Mode = theme === "dark" ? "light" : "dark"
    try { localStorage.setItem(CHOICE_KEY, next) } catch { /* sin almacenamiento */ }
    setChoice(next)
  }

  // La liga dice cómo se ve por omisión (LeagueContext lo llama).
  const setLeagueThemeDefault = useCallback((mode: Mode | null) => setLeagueDefault(mode), [])

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setLeagueThemeDefault }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error("useTheme debe usarse dentro de ThemeProvider")
  }
  return context
}

// Igual que useTheme pero sin error fuera del proveedor.
export function useOptionalTheme() {
  return useContext(ThemeContext)
}
