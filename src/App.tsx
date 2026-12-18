import { lazy, Suspense } from "react"
import { lazyPage } from "./utils/lazyPage"
import { Routes, Route, Navigate } from "react-router-dom"
import { AuthProvider } from "./context/AuthContext"
import { ThemeProvider } from "./context/ThemeContext"
import { ConfirmProvider } from "./context/ConfirmContext"
import { ToastProvider } from "./context/ToastContext"
import { UndoProvider } from "./context/UndoContext"

import LeagueLayout from "./layouts/LeagueLayout"
import Home from "./pages/Home"
import ProtectedRoute from "./guards/ProtectedRoute"

// Mejoras · E4: el resto de las pantallas se descarga solo al entrar a
// ellas (el Inicio de la liga va incluido para que abra al instante).
const Landing = lazyPage(() => import("./pages/Landing"))
const About = lazyPage(() => import("./pages/About"))
const PrivacyNotice = lazyPage(() => import("./pages/PrivacyNotice"))
const Contact = lazyPage(() => import("./pages/Contact"))
const Calendar = lazyPage(() => import("./pages/Calendar"))
const Results = lazyPage(() => import("./pages/Results"))
const Standings = lazyPage(() => import("./pages/Standings"))
const Playoffs = lazyPage(() => import("./pages/Playoffs"))
const PlayerStats = lazyPage(() => import("./pages/PlayerStats"))
const Reglamento = lazyPage(() => import("./pages/Reglamento"))
const Teams = lazyPage(() => import("./pages/Teams"))
const TeamProfile = lazyPage(() => import("./pages/TeamProfile"))
const PlayerProfile = lazyPage(() => import("./pages/PlayerProfile"))
const MatchDetail = lazyPage(() => import("./pages/MatchDetail"))
const Compare = lazyPage(() => import("./pages/Compare"))
const History = lazyPage(() => import("./pages/History"))
const Quiniela = lazyPage(() => import("./pages/Quiniela"))
const MatchDayEditor = lazyPage(() => import('./pages/admin/MatchdayEditor'))
const MatchDayCreator = lazyPage(() => import("./pages/admin/MatchdayCreator"))
const MatchdayManager = lazyPage(() => import("./pages/admin/MatchdayManager"))
const SeasonAdministrator = lazyPage(() => import("./pages/admin/SeasonAdministrator"))
const TeamManager = lazyPage(() => import("./pages/admin/TeamManager"))
const VenueManager = lazyPage(() => import("./pages/admin/VenueManager"))
const UserManager = lazyPage(() => import("./pages/admin/UserManager"))
const AdminDashboard = lazyPage(() => import("./pages/admin/AdminDashboard"))
const PhotoManager = lazyPage(() => import("./pages/PhotoManager"))
const ConfigManager = lazyPage(() => import("./pages/admin/ConfigManager"))
const CoachTeamManager = lazyPage(() => import("./pages/admin/CoachTeamManager"))
const TournamentWizard = lazyPage(() => import("./pages/admin/TournamentWizard"))
const ActivityLogPage = lazyPage(() => import("./pages/admin/ActivityLogPage"))
const AnalyticsPage = lazyPage(() => import("./pages/admin/AnalyticsPage"))
const RegistrationsPage = lazyPage(() => import("./pages/admin/RegistrationsPage"))
const Registration = lazyPage(() => import("./pages/Registration"))
const RegistrationStatus = lazyPage(() => import("./pages/RegistrationStatus"))
const RegistrationJoin = lazyPage(() => import("./pages/RegistrationJoin"))

// Página de prueba del rediseño 2027: solo existe en desarrollo (no entra al build).
const UiPlayground = import.meta.env.DEV ? lazy(() => import("./pages/dev/UiPlayground")) : null

function App() {
  return (
    <ThemeProvider>
    <ToastProvider>
    <UndoProvider>
    <ConfirmProvider>
    <AuthProvider>
      <Suspense fallback={null}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/nosotros" element={<About />} />
        <Route path="/privacidad" element={<PrivacyNotice />} />
        <Route path="/contacto" element={<Contact />} />
        {UiPlayground && <Route path="/_ui" element={<Suspense fallback={null}><UiPlayground /></Suspense>} />}

        <Route path="/:leagueSlug" element={<LeagueLayout />}>
          <Route index element={<Home />} />
          <Route path="calendario" element={<Calendar />} />
          <Route path="results" element={<Results />} />
          <Route path="partido/:matchId" element={<MatchDetail />} />
          <Route path="tabla" element={<Standings />} />
          <Route path="playoffs" element={<Playoffs />} />
          <Route path="estadisticas" element={<PlayerStats />} />
          <Route path="reglamento" element={<Reglamento />} />
          <Route path="fotos" element={<PhotoManager />} />
          <Route path="equipos" element={<Teams />} />
          <Route path="equipos/:teamId" element={<TeamProfile />} />
          <Route path="jugadores/:playerId" element={<PlayerProfile />} />
          <Route path="comparar" element={<Compare />} />
          <Route path="historia" element={<History />} />
          <Route path="quiniela" element={<Quiniela />} />
          <Route path="inscripcion" element={<Registration />} />
          <Route path="inscripcion/mi" element={<RegistrationStatus />} />
          <Route path="unirme/:code" element={<RegistrationJoin />} />
          <Route path="/:leagueSlug/admin" element={ <ProtectedRoute> <AdminDashboard /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/gestor" element={ <ProtectedRoute> <SeasonAdministrator /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/editar" element={ <ProtectedRoute allowReferee> <MatchDayEditor /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/cancha" element={ <ProtectedRoute allowReferee> <MatchDayEditor fieldMode /> </ProtectedRoute> }/>
          {/* Modo cancha unificado: la asistencia ahora vive dentro del modo cancha */}
          <Route path="/:leagueSlug/admin/asistencia" element={ <Navigate to="../cancha?vista=asistencia" relative="path" replace /> }/>
          <Route path="/:leagueSlug/admin/crear" element={ <ProtectedRoute> <MatchDayCreator /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/jornadas" element={ <ProtectedRoute> <MatchdayManager /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/equipos" element={ <ProtectedRoute> <TeamManager /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/sedes" element={ <ProtectedRoute> <VenueManager /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/usuarios" element={ <ProtectedRoute> <UserManager /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/configuracion" element={ <ProtectedRoute> <ConfigManager /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/mi-equipo" element={ <ProtectedRoute allowCoach> <CoachTeamManager /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/torneo" element={ <ProtectedRoute> <TournamentWizard /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/actividad" element={ <ProtectedRoute> <ActivityLogPage /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/analitica" element={ <ProtectedRoute> <AnalyticsPage /> </ProtectedRoute> }/>
          <Route path="/:leagueSlug/admin/inscripciones" element={ <ProtectedRoute> <RegistrationsPage /> </ProtectedRoute> }/>
        </Route>

        <Route path="*" element={<p>Liga no encontrada</p>} />
      </Routes>
      </Suspense>
    </AuthProvider>
    </ConfirmProvider>
    </UndoProvider>
    </ToastProvider>
    </ThemeProvider>
  )
}

export default App
