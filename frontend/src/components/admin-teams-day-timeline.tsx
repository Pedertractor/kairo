import { useEffect, useMemo, useState } from 'react'

import { FilterField } from '@/components/responsive-filters'
import { TeamDayTimeline } from '@/components/team-day-timeline'
import { Card, CardContent } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ALL_LEADERS,
  ALL_TEAMS,
  useAdminTeamsDayDashboard,
} from '@/hooks/use-admin-teams-day-dashboard'
import { useAuth } from '@/hooks/use-auth'
import { api } from '@/lib/api-handler'
import { toDateKey } from '@/lib/date'
import { cn } from '@/lib/utils'
import type { SupervisorLeadersResponse } from '@/types/team'

const COLOR_BY_MEMBER = 'member'
const COLOR_BY_TAG = 'tag'

const COLOR_MODE_LABELS = {
  [COLOR_BY_MEMBER]: 'Por funcionário',
  [COLOR_BY_TAG]: 'Por etiqueta',
} as const

interface LeaderOption {
  id: string
  name: string
}

/**
 * The leaders a supervisor can narrow the timeline to: their own teams first
 * (when they admin any), then each registered leader below them with a team.
 */
function useSupervisorLeaderOptions(enabled: boolean) {
  const { user } = useAuth()
  const [leaders, setLeaders] = useState<LeaderOption[]>([])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false

    api<SupervisorLeadersResponse>('/supervisor/leaders', {
      toastOnError: false,
      toastOnSuccess: false,
    })
      .then((data) => {
        if (cancelled) return
        const byId = new Map<string, LeaderOption>()
        for (const leader of data.leaders) {
          if (leader.userId && leader.teamCount > 0 && !byId.has(leader.userId)) {
            byId.set(leader.userId, { id: leader.userId, name: leader.name })
          }
        }
        setLeaders(
          [...byId.values()].sort((left, right) =>
            left.name.localeCompare(right.name, 'pt-BR'),
          ),
        )
      })
      .catch(() => {
        if (!cancelled) setLeaders([])
      })

    return () => {
      cancelled = true
    }
  }, [enabled])

  return useMemo(() => {
    if (!enabled || !user) return []
    const own = user.hasOwnedTeams
      ? [{ id: user.id, name: 'Minhas equipes' }]
      : []
    return [...own, ...leaders.filter((leader) => leader.id !== user.id)]
  }, [enabled, leaders, user])
}

interface AdminTeamsDayTimelineProps {
  /** Supervisors narrow the timeline to one of their leaders. */
  showLeaderFilter?: boolean
}

export function AdminTeamsDayTimeline({
  showLeaderFilter = false,
}: AdminTeamsDayTimelineProps) {
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()))
  const [leaderFilter, setLeaderFilter] = useState(ALL_LEADERS)
  const [teamFilter, setTeamFilter] = useState(ALL_TEAMS)
  const [colorMode, setColorMode] = useState(COLOR_BY_MEMBER)
  const leaderOptions = useSupervisorLeaderOptions(showLeaderFilter)
  const { teams, members, blocks, absences, isLoading } =
    useAdminTeamsDayDashboard(selectedDate, teamFilter, leaderFilter)

  function handleLeaderChange(value: string | null) {
    setLeaderFilter(value ?? ALL_LEADERS)
    // The teams list belongs to the picked leader, so a team picked before may not exist there.
    setTeamFilter(ALL_TEAMS)
  }

  return (
    <div className='flex min-w-0 max-w-full flex-col gap-5'>
      <section className='flex flex-col gap-3'>
        <h2 className='text-base font-semibold'>Filtros</h2>
        <Card className='gap-0 rounded-xl border border-border/60 bg-card py-0 shadow-sm'>
          <CardContent
            className={cn(
              'grid grid-cols-1 gap-3 px-4 py-4 sm:grid-cols-2',
              showLeaderFilter && 'lg:grid-cols-3',
            )}
          >
            {showLeaderFilter ? (
              <FilterField id='timeline-leader' label='Líder'>
                <Select value={leaderFilter} onValueChange={handleLeaderChange}>
                  <SelectTrigger
                    id='timeline-leader'
                    className='w-full'
                    aria-label='Filtrar por líder'
                  >
                    <SelectValue placeholder='Todos os líderes'>
                      {(value) =>
                        value === ALL_LEADERS
                          ? 'Todos os líderes'
                          : (leaderOptions.find((leader) => leader.id === value)
                              ?.name ?? 'Todos os líderes')
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_LEADERS}>Todos os líderes</SelectItem>
                    {leaderOptions.map((leader) => (
                      <SelectItem key={leader.id} value={leader.id}>
                        {leader.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
            ) : null}

            <FilterField id='timeline-color-mode' label='Colorir por'>
              <Select
                value={colorMode}
                onValueChange={(value) =>
                  setColorMode(
                    value === COLOR_BY_TAG ? COLOR_BY_TAG : COLOR_BY_MEMBER,
                  )
                }
              >
                <SelectTrigger
                  id='timeline-color-mode'
                  className='w-full'
                  aria-label='Colorir timeline'
                >
                  <SelectValue placeholder={COLOR_MODE_LABELS[COLOR_BY_MEMBER]}>
                    {(value) =>
                      COLOR_MODE_LABELS[
                        value === COLOR_BY_TAG ? COLOR_BY_TAG : COLOR_BY_MEMBER
                      ]
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={COLOR_BY_MEMBER}>
                    {COLOR_MODE_LABELS[COLOR_BY_MEMBER]}
                  </SelectItem>
                  <SelectItem value={COLOR_BY_TAG}>
                    {COLOR_MODE_LABELS[COLOR_BY_TAG]}
                  </SelectItem>
                </SelectContent>
              </Select>
            </FilterField>

            <FilterField id='timeline-team' label='Equipe'>
              <Select
                value={teamFilter}
                onValueChange={(value) => setTeamFilter(value ?? ALL_TEAMS)}
              >
                <SelectTrigger
                  id='timeline-team'
                  className='w-full'
                  aria-label='Filtrar por equipe'
                >
                  <SelectValue placeholder='Todas as equipes'>
                    {(value) =>
                      value === ALL_TEAMS
                        ? 'Todas as equipes'
                        : (teams.find((team) => team.id === value)?.name ??
                          'Todas as equipes')
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_TEAMS}>Todas as equipes</SelectItem>
                  {teams.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
          </CardContent>
        </Card>
      </section>

      <TeamDayTimeline
        title='Timeline das equipes'
        blocks={blocks}
        absences={absences}
        members={members}
        selectedDate={selectedDate}
        onDateChange={setSelectedDate}
        isLoading={isLoading}
        colorBlocksByTag={colorMode === COLOR_BY_TAG}
      />
    </div>
  )
}
