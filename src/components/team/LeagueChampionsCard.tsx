import StatsTable from "./StatsTable"

// Rediseño 2027 · Campeón de liga por estadística: el mismo bloque de líderes
// (StatsTable) pero mostrando la categoría/división de cada jugador, porque el
// ranking junta a todos los jugadores de la liga.
function LeagueChampionsCard({ title, statKey, data, index = 0 }) {
  return <StatsTable title={title} statKey={statKey} data={data} index={index} withCategory />
}

export default LeagueChampionsCard
