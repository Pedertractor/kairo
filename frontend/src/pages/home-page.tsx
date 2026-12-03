import { useState } from 'react';
import { Plus } from 'lucide-react';

import { AdminTeamsDayTimeline } from '@/components/admin-teams-day-timeline';
import { DayTimeline } from '@/components/day-timeline';
import { HomeDashboardHeader } from '@/components/home-dashboard-header';
import { NoTeamMessage } from '@/components/no-team-message';
import { RecentWorkItemsCard } from '@/components/recent-work-items-card';
import { StartRecentWorkDialog } from '@/components/start-recent-work-dialog';
import { Button } from '@/components/ui/button';
import { useHomeData } from '@/hooks/use-home-data';
import { useActiveTimer } from '@/hooks/use-active-timer';
import { useAuth } from '@/hooks/use-auth';
import { toDateKey } from '@/lib/date';
import { cn } from '@/lib/utils';

export function HomePage() {
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => toDateKey(new Date()));
  const [startDialogOpen, setStartDialogOpen] = useState(false);
  const hasTeams = user?.hasTeams ?? false;
  const hasOwnedTeams = user?.hasOwnedTeams ?? false;
  const isSupervisor = user?.role === 'SUPERVISOR';
  const isLeader = user?.role === 'LEADER' || isSupervisor;
  // A supervisor follows the teams of the leaders below them even without teams of their own.
  const showTeamsTimeline = hasOwnedTeams || isSupervisor;
  const showRecentActivities = !hasOwnedTeams && !isLeader;
  const {
    timelineBlocks,
    timelineAbsences,
    recentItems,
    isLoadingTimeline,
    isLoadingRecent,
  } = useHomeData(selectedDate, {
    loadTimeline: hasTeams && !showTeamsTimeline,
    loadRecent: hasTeams && showRecentActivities,
  });
  const { hasTimerBar } = useActiveTimer();

  return (
    <div className='relative flex min-w-0 flex-1 flex-col gap-5 pb-4'>
      <HomeDashboardHeader />

      {!hasTeams && !isSupervisor ? (
        <NoTeamMessage />
      ) : (
        <>
          {hasTeams && showRecentActivities ? (
            <RecentWorkItemsCard items={recentItems} isLoading={isLoadingRecent} />
          ) : null}

          {showTeamsTimeline ? (
            <AdminTeamsDayTimeline showLeaderFilter={isSupervisor} />
          ) : (
            <DayTimeline
              blocks={timelineBlocks}
              absences={timelineAbsences}
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              isLoading={isLoadingTimeline}
            />
          )}

          {hasTeams ? (
            <>
              <StartRecentWorkDialog
                open={startDialogOpen}
                onOpenChange={setStartDialogOpen}
              />

              <Button
                type='button'
                size='icon-lg'
                className={cn(
                  'fixed right-6 z-20 size-14 rounded-full shadow-lg lg:right-10',
                  hasTimerBar ? 'bottom-24' : 'bottom-6',
                )}
                aria-label='Iniciar apontamento'
                onClick={() => setStartDialogOpen(true)}
              >
                <Plus className='size-6' />
              </Button>
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
