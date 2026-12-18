import { supabase } from '../libs/supabase'
import { runQuery } from '../libs/supabaseQuery'
import { invalidate } from '../utils/queryCache'

function invalidateFranchiseCaches() {
  invalidate('getTeamsByCategoryId')
  invalidate('getTeamsByCategoryIds')
  invalidate('getTeamById')
  invalidate('getTeamsByIds')
  invalidate('getTeamsByFranchiseIds')
}

export async function createFranchise(leagueId, { name, logoUrl, primaryColor }) {
  const result = await runQuery(
    supabase
      .from('Franchise')
      .insert([{
        league_id: Number(leagueId),
        name,
        logo_url: logoUrl || null,
        primary_color: primaryColor || null,
        active: true
      }])
      .select()
      .single(),
    'No se pudo crear la franquicia'
  )

  invalidateFranchiseCaches()
  return result
}
