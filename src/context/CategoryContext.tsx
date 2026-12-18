import { createContext, useContext, useEffect, useState } from "react"
import { useSeason } from "./SeasonContext"
import { useLeague } from "./LeagueContext"
import { readFavoriteTeam } from "../hooks/useFavoriteTeam"
import { getActiveCategoriesBySeasonId } from "../services/category.service"

const CategoryContext = createContext(null)

export function CategoryProvider({ children }) {
  const { season } = useSeason()
  const { league } = useLeague()

  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState(null)
  const [loading, setLoading] = useState(true)

useEffect(() => {
  if (!season?.id) {
    setCategories([])
    setCategory(null)
    setLoading(false)
    return
  }

  async function loadCategories() {
    try {
      setLoading(true)
      const data = await getActiveCategoriesBySeasonId(season.id)

      setCategories(data)

      if (data.length > 0) {
        // Mejoras · A1: si el aficionado sigue a un equipo, el sitio abre
        // en la categoría de su equipo.
        const fav = readFavoriteTeam(league?.id)
        const favCategory = fav?.category_id != null ? data.find(c => String(c.id) === String(fav.category_id)) : null
        setCategory(favCategory || data.find(c => c.type === "mixto") || data[0])
      } else {
        setCategory(null)
      }

    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  loadCategories()
  // La liga ya está cargada cuando llega la temporada; solo se recalcula
  // la categoría inicial al cambiar de temporada.
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [season?.id])


  return (
    <CategoryContext.Provider
      value={{ categories, category, setCategory, loading }}
    >
      {children}
    </CategoryContext.Provider>
  )
}

export function useCategory() {
  const context = useContext(CategoryContext)
  if (!context) {
    throw new Error("useCategory debe usarse dentro de CategoryProvider")
  }
  return context
}
