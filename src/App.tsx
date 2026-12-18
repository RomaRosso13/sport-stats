import { lazy, Suspense } from "react"
import { Routes, Route, Navigate } from "react-router-dom"
import { AuthProvider } from "./context/AuthContext"
import { ThemeProvider } from "./context/ThemeContext"
import { ConfirmProvider } from "./context/ConfirmContext"
import { ToastProvider } from "./context/ToastContext"

import LeagueLayout from "./layouts/LeagueLayout"
import Landing from "./pages/Landing"
import About from "./pages/About"
import PrivacyNotice from "./pages/PrivacyNotice"
import Contact from "./pages/Contact"
import Home from "./pages/Home"
import Calendar from "./pages/Calendar"
import Results from "./pages/Results"
import Standings from "./pages/Standings"
import Playoffs from "./pages/Playoffs"
import PlayerStats from "./pages/PlayerStats"
import Reglamento from "./pages/Reglamento"
import Teams from "./pages/Teams"
import TeamProfile from "./pages/TeamProfile"
import PlayerProfile from "./pages/PlayerProfile"
import MatchDetail from "./pages/MatchDetail"
import Compare from "./pages/Compare"
import History from "./pages/History"
import ProtectedRoute from "./guards/ProtectedRoute"
import MatchDayEditor from './pages/admin/MatchdayEditor'
import MatchDayCreator from "./pages/admin/MatchdayCreator"
import MatchdayManager from "./pages/admin/MatchdayManager"
import SeasonAdministrator from "./pages/admin/SeasonAdministrator"
import TeamManager from "./pages/admin/TeamManager"
import VenueManager from "./pages/admin/VenueManager"
import UserManager from "./pages/admin/UserManager"
import AdminDashboard from "./pages/admin/AdminDashboard"
import PhotoManager from "./pages/PhotoManager"
import ConfigManager from "./pages/admin/ConfigManager"
import CoachTeamManager from "./pages/admin/CoachTeamManager"
import TournamentWizard from "./pages/admin/TournamentWizard"
import ActivityLogPage from "./pages/admin/ActivityLogPage"

// Página de prueba del rediseño 2027: solo existe en desarrollo (no entra al build).
const UiPlayground = import.meta.env.DEV ? lazy(() => import("./pages/dev/UiPlayground")) : null

function App() {
  return (
    <ThemeProvider>
    <ToastProvider>
    <ConfirmProvider>
    <AuthProvider>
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
        </Route>

        <Route path="*" element={<p>Liga no encontrada</p>} />
      </Routes>
    </AuthProvider>
    </ConfirmProvider>
    </ToastProvider>
    </ThemeProvider>
  )
}

export default App
