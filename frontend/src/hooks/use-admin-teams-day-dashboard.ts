import { useCallback, useEffect, useState } from 'react'

import { api } from '@/lib/api-handler'
import { subscribeHomeDataInvalidation } from '@/lib/home-data-invalidation'
import { fetchCached } from '@/lib/query-cache'
import type { AdminTeamsDayDashboard } from '@/types/time-entry'

const ALL_TEAMS = 'all'
const ALL_LEADERS = 'all'

function fetchAdminTeamsDayDashboard(
  date: string,
  teamId: string | null,
  leaderId: string | null,
  force = false,
) {
  const params = new URLSearchParams({ date })

  if (teamId) {
    params.set('teamId', teamId)
  }

  if (leaderId) {
    params.set('leaderId', leaderId)
  }

  return fetchCached(
    `admin-teams-day:${date}:${leaderId ?? ALL_LEADERS}:${teamId ?? ALL_TEAMS}`,
    () =>
      api<AdminTeamsDayDashboard>(
        `/time-entries/admin-teams/day?${params.toString()}`,
        { toastOnError: false },
      ),
    60_000,
    force,
  )
}

/**
 * Day timeline of the teams the user admins. For a supervisor the API also
 * includes the teams of the leaders below them; `leaderFilter` narrows to one.
 */
export function useAdminTeamsDayDashboard(
  selectedDate: string,
  teamFilter: string,
  leaderFilter: string = ALL_LEADERS,
) {
  const selectedTeamId = teamFilter === ALL_TEAMS ? null : teamFilter
  const selectedLeaderId = leaderFilter === ALL_LEADERS ? null : leaderFilter
  const [dashboard, setDashboard] = useState<AdminTeamsDayDashboard | null>(
    null,
  )
  const [isLoading, setIsLoading] = useState(true)

  const loadDashboard = useCallback(
    async (force = false) => {
      setIsLoading(true)

      try {
        const data = await fetchAdminTeamsDayDashboard(
          selectedDate,
          selectedTeamId,
          selectedLeaderId,
          force,
        )
        setDashboard(data)
      } finally {
        setIsLoading(false)
      }
    },
    [selectedDate, selectedTeamId, selectedLeaderId],
  )

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  useEffect(
    () => subscribeHomeDataInvalidation(() => void loadDashboard(true)),
    [loadDashboard],
  )

  return {
    teams: dashboard?.teams ?? [],
    members: dashboard?.members ?? [],
    blocks: dashboard?.blocks ?? [],
    absences: dashboard?.absences ?? [],
    isLoading,
  }
}

export { ALL_LEADERS, ALL_TEAMS }
