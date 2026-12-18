import { useFavoriteTeam } from "../../hooks/useFavoriteTeam"
import type { FavoriteTeam } from "../../hooks/useFavoriteTeam"
import "./FollowTeamButton.css"

// Mejoras · A1 — "Seguir" / "Mi equipo". Hereda el color del texto de
// donde se ponga (en el perfil, el contraste sobre el color del equipo).
function FollowTeamButton({ team, className = "" }: { team: FavoriteTeam; className?: string }) {
  const { isFavorite, follow, unfollow } = useFavoriteTeam()
  const on = isFavorite(team.id)

  return (
    <button
      type="button"
      className={`follow-btn ${on ? "is-on" : ""} ${className}`.trim()}
      aria-pressed={on}
      title={on ? "Dejar de seguir" : "Seguir a este equipo: verás sus partidos primero"}
      onClick={() => (on ? unfollow() : follow(team))}
    >
      <svg className="follow-btn-star" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" />
      </svg>
      {on ? "Mi equipo" : "Seguir"}
    </button>
  )
}

export default FollowTeamButton
