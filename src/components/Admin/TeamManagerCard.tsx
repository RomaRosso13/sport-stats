import type { CSSProperties } from 'react'
import { getContrastText, isValidHex } from '../../utils/colorMath'
import './TeamManagerCard.css'

const CATEGORY_LABELS = { Mixto: 'Mixto', Femenil: 'Femenil', Varonil: 'Varonil' }

// Rediseño 2027 · Equipo como "carril" de su color (maqueta "AdminEquipos"):
// nombre grande, categoría y jugadores. El elegido se ve pleno y los demás
// apagados. En modo fusión cada carril se marca/desmarca.
function TeamManagerCard({ team, isSelected, onSelect, franchiseCategories, activeCategoryType, showPayment = false, mergeMode, mergeSelected, onToggleMergeSelect, index = 0 }) {
  const playerCount = (team.Player || []).filter(p => p.active !== false).length
  const isFranchise = !!franchiseCategories && franchiseCategories.length > 1
  const bg = isValidHex(team.primary_color) ? team.primary_color : '#2A2A30'
  const pressed = mergeMode ? !!mergeSelected : !!isSelected

  const meta = isFranchise
    ? franchiseCategories.map(c => CATEGORY_LABELS[c.type] || c.type).join(' · ')
    : CATEGORY_LABELS[activeCategoryType] || activeCategoryType

  return (
    <button
      type="button"
      className={`tm-lane ${pressed ? 'is-on' : ''} ${team.active === false ? 'is-inactive' : ''}`}
      style={{ '--lane-bg': bg, '--lane-fg': getContrastText(bg), '--i': Math.min(index, 14) } as CSSProperties}
      aria-pressed={pressed}
      onClick={() => (mergeMode ? onToggleMergeSelect(team) : onSelect(team))}
    >
      {mergeMode && <span className="tm-lane-check" aria-hidden="true">{mergeSelected ? '✓' : ''}</span>}
      <span className="tm-lane-name">{team.name}</span>
      {showPayment && team.active !== false && !team.paid && <span className="tm-lane-pay">Pago pendiente</span>}
      <span className="tm-lane-meta">
        {team.active === false ? 'INACTIVO · ' : ''}{meta ? `${meta} · ` : ''}{playerCount}
      </span>
    </button>
  )
}

export default TeamManagerCard
