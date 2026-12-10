import { useEffect, useState } from 'react'

import { TeamDayTimeline } from '@/components/team-day-timeline'
import { api } from '@/lib/api-handler'
import { toDateKey } from '@/lib/date'
import type { AdminTeamsDayDashboard } from '@/types/time-entry'

type AdminLeaderDayTimelineProps = {
  title: string
} & (
  | {
      leaderId: string
      /** Narrows the timeline to one collaborator of the leader. */
      userId?: string
    }
  | {
      leaderId?: undefined
      /** With no leader, the timeline of this person, in every team. */
      userId: string
    }
)

/**
 * Day timeline for the admin panel: of a leader's / supervisor's
 * collaborators, or of one person when no leader is picked.
 */
export function AdminLeaderDayTimeline({
  leaderId,
  userId,
  title,
}: AdminLeaderDayTimelineProps) {
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()))
  const [dashboard, setDashboard] = useState<AdminTeamsDayDashboard | null>(
    null,
  )
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const params = new URLSearchParams({ date: selectedDate })
    let path: string

    if (leaderId) {
      if (userId) params.set('userId', userId)
      path = `/admin/dashboard/leaders/${encodeURIComponent(leaderId)}/day`
    } else {
      path = `/admin/dashboard/users/${encodeURIComponent(userId ?? '')}/day`
    }

    setIsLoading(true)
    api<AdminTeamsDayDashboard>(`${path}?${params.toString()}`, {
      toastOnSuccess: false,
    })
      .then((data) => {
        if (!cancelled) setDashboard(data)
      })
      .catch(() => {
        if (!cancelled) setDashboard(null)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [leaderId, selectedDate, userId])

  return (
    <TeamDayTimeline
      title={title}
      blocks={dashboard?.blocks ?? []}
      absences={dashboard?.absences ?? []}
      members={dashboard?.members ?? []}
      selectedDate={selectedDate}
      onDateChange={setSelectedDate}
      isLoading={isLoading}
    />
  )
}
