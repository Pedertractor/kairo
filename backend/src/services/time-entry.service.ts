import type { TimeEntry } from '../generated/client.js';
import { TeamRole, UserRole } from '../generated/client.js';
import { CardHistoryRepository } from '../repositories/card-history.repository.js';
import { CardRepository } from '../repositories/card.repository.js';
import {
  toHierarchyPerson,
  type HierarchyRepository,
} from '../repositories/hierarchy.repository.js';
import { TaskRepository } from '../repositories/task.repository.js';
import { TeamRepository } from '../repositories/team.repository.js';
import { TimeEntryRepository } from '../repositories/time-entry.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import type {
  ActiveTimer,
  DayDashboard,
  DayTimelineBlock,
  PaginatedTaskTimeEntries,
  PaginatedTeamTimeEntries,
  PaginatedUserTimeEntries,
  RecentWorkItem,
  RecentWorkItemKind,
  TaskTimeEntrySummary,
  AdminTeamsDayDashboard,
  TeamDayDashboard,
  TeamDayTimelineBlock,
  TeamTimeEntrySummary,
  TimeEntrySummary,
  UserTimeEntrySummary,
} from '../types/time-entry.types.js';
import {
  formatDateKey,
  parseDayBounds,
  shiftDateKey,
} from '../utils/app-timezone.js';
import { AppError } from '../utils/errors.js';
import { MENSAGENS } from '../utils/response.js';
import {
  assertTeamAdminOrFlag,
  assertTeamMembership,
} from '../utils/team-access.js';
import { getEntryDurationSeconds } from '../utils/time-entry-duration.js';
import {
  mapAbsencesToDayBlocks,
  mapAbsencesToTeamDayBlocks,
} from '../utils/timeline-absences.js';
import { AbsenceService } from './absence.service.js';
import { releaseActivityIfIdle } from './card-status-sync.js';
import { releaseTaskIfIdle } from './task-status-sync.js';

function toTimeEntrySummary(entry: TimeEntry): TimeEntrySummary {
  return {
    id: entry.id,
    cardId: entry.cardId,
    taskId: entry.taskId,
    userId: entry.userId,
    type: entry.type,
    startedAt: entry.startedAt.toISOString(),
    endedAt: entry.endedAt?.toISOString() ?? null,
    durationSeconds: entry.durationSeconds,
    note: entry.note,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
  };
}

type ActiveEntryWithRelations = TimeEntry & {
  card: {
    id: string;
    title: string;
    teamId: string;
    type: string;
  } | null;
  task: {
    id: string;
    title: string;
    card: {
      id: string;
      title: string;
      teamId: string;
      type: string;
    };
  } | null;
};

function toActiveTimer(entry: ActiveEntryWithRelations): ActiveTimer | null {
  if (entry.taskId && entry.task) {
    const parentCard = entry.task.card;

    if (!parentCard || parentCard.type !== 'PROJECT') {
      return null;
    }

    return {
      timeEntry: toTimeEntrySummary(entry),
      task: {
        id: entry.task.id,
        title: entry.task.title,
        teamId: parentCard.teamId,
        projectId: parentCard.id,
        projectTitle: parentCard.title,
      },
    };
  }

  if (!entry.cardId || !entry.card || entry.card.type !== 'ACTIVITY') {
    return null;
  }

  return {
    timeEntry: toTimeEntrySummary(entry),
    activity: {
      id: entry.card.id,
      title: entry.card.title,
      teamId: entry.card.teamId,
    },
  };
}

type RecentEntry = Awaited<
  ReturnType<TimeEntryRepository['findRecentByUserId']>
>[number];

type UserEntry = Awaited<
  ReturnType<TimeEntryRepository['findByUserId']>
>[number];

type DayEntry = Awaited<
  ReturnType<TimeEntryRepository['findOverlappingDay']>
>[number];

type TeamDayEntry = Awaited<
  ReturnType<TimeEntryRepository['findOverlappingDayByTeamId']>
>[number];

type TaskEntryWithUser = Awaited<
  ReturnType<TimeEntryRepository['findByTaskId']>
>[number];

type CardEntryWithUser = Awaited<
  ReturnType<TimeEntryRepository['findByCardId']>
>[number];

type TeamEntry = Awaited<
  ReturnType<TimeEntryRepository['findByTeamId']>
>[number];

function toTaskTimeEntrySummary(
  entry: TaskEntryWithUser | CardEntryWithUser,
): TaskTimeEntrySummary {
  return {
    id: entry.id,
    userId: entry.userId,
    userName: entry.user.name,
    type: entry.type,
    startedAt: entry.startedAt.toISOString(),
    endedAt: entry.endedAt?.toISOString() ?? null,
    durationSeconds:
      entry.durationSeconds ?? getEntryDurationSeconds(entry),
    note: entry.note,
  };
}

function getClippedBlockTimes(
  entry: { startedAt: Date; endedAt: Date | null },
  dayStart: Date,
  dayEnd: Date,
  now: Date,
): { startedAt: string; endedAt: string | null; isActive: boolean } | null {
  const entryEnd = entry.endedAt ?? now;
  const overlapStart = new Date(
    Math.max(entry.startedAt.getTime(), dayStart.getTime()),
  );
  const overlapEnd = new Date(Math.min(entryEnd.getTime(), dayEnd.getTime()));

  if (overlapStart >= overlapEnd) {
    return null;
  }

  const continuesAfterDay = entryEnd.getTime() > dayEnd.getTime();
  const isLiveOnThisDay = entry.endedAt === null && !continuesAfterDay;

  return {
    startedAt: overlapStart.toISOString(),
    endedAt: isLiveOnThisDay ? null : overlapEnd.toISOString(),
    isActive: isLiveOnThisDay,
  };
}

function getOverlapSeconds(
  entryStart: Date,
  entryEnd: Date,
  dayStart: Date,
  dayEnd: Date,
): number {
  const start = Math.max(entryStart.getTime(), dayStart.getTime());
  const end = Math.min(entryEnd.getTime(), dayEnd.getTime());

  return Math.max(0, Math.floor((end - start) / 1000));
}

function mapDayEntryToBlock(
  entry: DayEntry,
  dayStart: Date,
  dayEnd: Date,
  now: Date,
): DayTimelineBlock | null {
  const clipped = getClippedBlockTimes(entry, dayStart, dayEnd, now);

  if (!clipped) {
    return null;
  }

  if (entry.task) {
    const parentCard = entry.task.card;

    if (!parentCard) {
      return null;
    }

    return {
      id: entry.id,
      title: `${parentCard.title} · ${entry.task.title}`,
      kind: 'TASK',
      teamId: parentCard.teamId,
      tag: parentCard.tag,
      startedAt: clipped.startedAt,
      endedAt: clipped.endedAt,
      isActive: clipped.isActive,
    };
  }

  if (!entry.card) {
    return null;
  }

  const kind = entry.card.type as RecentWorkItemKind;

  if (kind !== 'ACTIVITY' && kind !== 'PROJECT') {
    return null;
  }

  return {
    id: entry.id,
    title: entry.card.title,
    kind,
    teamId: entry.card.teamId,
    tag: entry.card.tag,
    startedAt: clipped.startedAt,
    endedAt: clipped.endedAt,
    isActive: clipped.isActive,
  };
}

function mapTeamDayEntryToBlock(
  entry: TeamDayEntry,
  dayStart: Date,
  dayEnd: Date,
  now: Date,
  teamNameById?: Map<string, string>,
): TeamDayTimelineBlock | null {
  const mapped = mapDayEntryToBlock(entry, dayStart, dayEnd, now);

  if (!mapped) {
    return null;
  }

  return {
    ...mapped,
    userId: entry.user.id,
    userName: entry.user.name,
    teamName: teamNameById?.get(mapped.teamId),
  };
}

function resolveDayEntryTeamId(entry: {
  card: { teamId: string } | null;
  task: { card: { teamId: string } } | null;
}): string | null {
  return entry.card?.teamId ?? entry.task?.card.teamId ?? null;
}

function toTeamDayEntriesForUser(
  entries: DayEntry[],
  user: { userId: string; userName: string },
  /** Keeps only entries in these teams; without it, every entry is kept. */
  allowedTeamIds?: Set<string>,
): TeamDayEntry[] {
  const timelineUser = { id: user.userId, name: user.userName };

  return entries
    .filter((entry) => {
      if (!allowedTeamIds) return true;

      const teamId = resolveDayEntryTeamId(entry);

      return teamId !== null && allowedTeamIds.has(teamId);
    })
    .map((entry) => ({ ...entry, user: timelineUser }) as TeamDayEntry);
}

function assembleTeamDayDashboard(
  targetDate: string,
  entries: TeamDayEntry[],
  previousEntries: TeamDayEntry[],
  absencePeriods: Array<{
    id: string;
    userId: string;
    user: { name: string };
    startedAt: Date;
    endedAt: Date | null;
  }>,
  dayStart: Date,
  dayEnd: Date,
  prevStart: Date,
  prevEnd: Date,
  now: Date,
  teamNameById?: Map<string, string>,
): TeamDayDashboard {
  let loggedSeconds = 0;
  const activeMemberIds = new Set<string>();

  for (const entry of entries) {
    const entryEnd = entry.endedAt ?? now;
    loggedSeconds += getOverlapSeconds(
      entry.startedAt,
      entryEnd,
      dayStart,
      dayEnd,
    );
    activeMemberIds.add(entry.userId);
  }

  let previousLoggedSeconds = 0;

  for (const entry of previousEntries) {
    const entryEnd = entry.endedAt ?? now;
    previousLoggedSeconds += getOverlapSeconds(
      entry.startedAt,
      entryEnd,
      prevStart,
      prevEnd,
    );
  }

  const changePercent =
    previousLoggedSeconds > 0
      ? Math.round(
          ((loggedSeconds - previousLoggedSeconds) / previousLoggedSeconds) *
            100,
        )
      : null;

  const blocks = entries
    .map((entry) =>
      mapTeamDayEntryToBlock(entry, dayStart, dayEnd, now, teamNameById),
    )
    .filter((block): block is TeamDayTimelineBlock => block !== null);
  const absences = mapAbsencesToTeamDayBlocks(
    absencePeriods.map((period) => ({
      id: period.id,
      userId: period.userId,
      userName: period.user.name,
      startedAt: period.startedAt,
      endedAt: period.endedAt,
    })),
    dayStart,
    dayEnd,
    now,
  );

  return {
    date: targetDate,
    stats: {
      loggedSeconds,
      changePercent,
      activeMembers: activeMemberIds.size,
    },
    blocks,
    absences,
  };
}

function getWorkItemKey(entry: DayEntry): string | null {
  if (entry.taskId) {
    return `task:${entry.taskId}`;
  }

  if (entry.cardId) {
    return `card:${entry.cardId}`;
  }

  return null;
}

function mapRecentEntry(entry: RecentEntry): RecentWorkItem | null {
  if (entry.task) {
    const parentCard = entry.task.card;

    if (!parentCard) {
      return null;
    }

    return {
      kind: 'TASK',
      id: entry.task.id,
      title: entry.task.title,
      teamId: parentCard.teamId,
      teamName: parentCard.team.name,
      status: entry.task.status,
      parentTitle: parentCard.title,
      lastWorkedAt: entry.startedAt.toISOString(),
      canStartTimer: !['DONE', 'CANCELED'].includes(entry.task.status),
      activityId: null,
      projectId: parentCard.id,
      taskId: entry.task.id,
    };
  }

  if (!entry.card) {
    return null;
  }

  const kind = entry.card.type as RecentWorkItemKind;

  if (kind !== 'ACTIVITY' && kind !== 'PROJECT') {
    return null;
  }

  return {
    kind,
    id: entry.card.id,
    title: entry.card.title,
    teamId: entry.card.teamId,
    teamName: entry.card.team.name,
    status: entry.card.status,
    parentTitle: null,
    lastWorkedAt: entry.startedAt.toISOString(),
    canStartTimer:
      kind === 'ACTIVITY' &&
      !['DONE', 'CANCELED'].includes(entry.card.status),
    activityId: kind === 'ACTIVITY' ? entry.card.id : null,
    projectId: kind === 'PROJECT' ? entry.card.id : null,
    taskId: null,
  };
}

function mapUserTimeEntry(entry: UserEntry): UserTimeEntrySummary | null {
  if (entry.task) {
    const parentCard = entry.task.card;

    if (!parentCard) {
      return null;
    }

    return {
      id: entry.id,
      type: entry.type,
      startedAt: entry.startedAt.toISOString(),
      endedAt: entry.endedAt?.toISOString() ?? null,
      durationSeconds:
        entry.durationSeconds ?? getEntryDurationSeconds(entry),
      note: entry.note,
      kind: 'TASK',
      title: entry.task.title,
      parentTitle: parentCard.title,
      teamId: parentCard.teamId,
      teamName: parentCard.team.name,
      activityId: null,
      projectId: parentCard.id,
      taskId: entry.task.id,
    };
  }

  if (!entry.card) {
    return null;
  }

  const kind = entry.card.type as RecentWorkItemKind;

  if (kind !== 'ACTIVITY' && kind !== 'PROJECT') {
    return null;
  }

  return {
    id: entry.id,
    type: entry.type,
    startedAt: entry.startedAt.toISOString(),
    endedAt: entry.endedAt?.toISOString() ?? null,
    durationSeconds:
      entry.durationSeconds ?? getEntryDurationSeconds(entry),
    note: entry.note,
    kind,
    title: entry.card.title,
    parentTitle: null,
    teamId: entry.card.teamId,
    teamName: entry.card.team.name,
    activityId: kind === 'ACTIVITY' ? entry.card.id : null,
    projectId: kind === 'PROJECT' ? entry.card.id : null,
    taskId: null,
  };
}

function mapTeamTimeEntry(entry: TeamEntry): TeamTimeEntrySummary | null {
  const mapped = mapUserTimeEntry(entry);

  if (!mapped) {
    return null;
  }

  return {
    ...mapped,
    userId: entry.user.id,
    userName: entry.user.name,
  };
}

interface TeamsDayScope {
  /** Narrow to one team admin's teams: the caller or, for a supervisor, one of their leaders. */
  leaderId?: string;
  /** Supervisors also see the teams of the leaders below them in the hierarchy. */
  includeSupervisedLeaders?: boolean;
}

export class TimeEntryService {
  constructor(
    private readonly timeEntryRepository: TimeEntryRepository,
    private readonly cardRepository: CardRepository,
    private readonly teamRepository: TeamRepository,
    private readonly taskRepository: TaskRepository,
    private readonly userRepository: UserRepository,
    private readonly absenceService: AbsenceService,
    private readonly cardHistoryRepository: CardHistoryRepository,
    private readonly hierarchyRepository?: Pick<
      HierarchyRepository,
      'findLeaderUserIdsOfSupervisor'
    >,
  ) {}

  async getActiveTimer(userId: string): Promise<ActiveTimer | null> {
    const entry = await this.timeEntryRepository.findActiveByUserId(userId);

    if (!entry) {
      return null;
    }

    return toActiveTimer(entry);
  }

  private async pauseWorkForStoppedEntry(
    taskId: string | null | undefined,
    cardId: string | null | undefined,
    userId: string,
  ): Promise<void> {
    await releaseTaskIfIdle(
      this.timeEntryRepository,
      this.taskRepository,
      taskId,
    );
    await releaseActivityIfIdle(
      this.timeEntryRepository,
      this.cardRepository,
      cardId,
      userId,
    );
  }

  private async assertTeamMember(teamId: string, userId: string) {
    const membership = await this.teamRepository.findMembershipByTeamAndUser(
      teamId,
      userId,
    );
    return assertTeamMembership(membership);
  }

  /** Read-only endpoints also accept supervisors and admins via the hierarchy. */
  private async assertTeamReader(teamId: string, userId: string) {
    const access = await this.teamRepository.findReadAccessByTeamAndUser(
      teamId,
      userId,
    );

    return assertTeamMembership(access);
  }

  private async assertActiveUser(userId: string) {
    const user = await this.userRepository.findById(userId);

    if (!user || !user.active) {
      throw new AppError(404, MENSAGENS.USUARIO_NAO_ENCONTRADO);
    }
    return user;
  }

  async startActivityTimer(
    teamId: string,
    activityId: string,
    userId: string,
  ): Promise<ActiveTimer> {
    await this.assertActiveUser(userId);
    await this.assertTeamMember(teamId, userId);

    const card = await this.cardRepository.findActivityById(activityId);

    if (!card || card.teamId !== teamId || card.type !== 'ACTIVITY') {
      throw new AppError(404, MENSAGENS.NAO_ENCONTRADO);
    }

    if (card.status === 'DONE' || card.status === 'CANCELED') {
      throw new AppError(400, MENSAGENS.ATIVIDADE_TIMER_STATUS_INVALIDO);
    }

    const activeEntry =
      await this.timeEntryRepository.findActiveByUserId(userId);

    if (activeEntry?.cardId === activityId) {
      throw new AppError(400, MENSAGENS.TIMER_JA_ATIVO);
    }

    const startedAt = new Date();

    if (activeEntry) {
      await this.timeEntryRepository.stopEntry(activeEntry, startedAt);
      await this.pauseWorkForStoppedEntry(
        activeEntry.taskId,
        activeEntry.cardId,
        userId,
      );
    }

    await this.absenceService.endCoveringAbsenceAt(userId, startedAt);

    const entry = await this.timeEntryRepository.startTimer({
      cardId: activityId,
      userId,
      startedAt,
    });

    const marked = await this.cardRepository.updateStatusIfOpen(
      activityId,
      'IN_PROGRESS',
      { assignedToId: userId, changedById: userId },
    );

    if (marked.count === 0) {
      await this.timeEntryRepository.deleteById(entry.id);
      throw new AppError(400, MENSAGENS.ATIVIDADE_TIMER_STATUS_INVALIDO);
    }

    if (card.assignedToId !== userId) {
      const starter = await this.userRepository.findById(userId);

      await this.cardHistoryRepository.createAssigneeChange({
        cardId: activityId,
        changedById: userId,
        fromAssignedToId: card.assignedToId,
        fromAssignedToName: card.assignedTo?.name ?? null,
        toAssignedToId: userId,
        toAssignedToName: starter?.name ?? null,
      });
    }

    return {
      timeEntry: toTimeEntrySummary(entry),
      activity: {
        id: card.id,
        title: card.title,
        teamId: card.teamId,
      },
    };
  }

  async startTaskTimer(
    projectId: string,
    taskId: string,
    userId: string,
  ): Promise<ActiveTimer> {
    await this.assertActiveUser(userId);

    const task = await this.taskRepository.findById(taskId);

    if (
      !task ||
      task.cardId !== projectId ||
      !task.card ||
      task.card.type !== 'PROJECT'
    ) {
      throw new AppError(404, MENSAGENS.NAO_ENCONTRADO);
    }

    if (task.status === 'DONE' || task.status === 'CANCELED'
      || task.card.status === 'DONE' || task.card.status === 'CANCELED' || task.card.deletedAt) {
      throw new AppError(400, MENSAGENS.TAREFA_TIMER_STATUS_INVALIDO);
    }

    await this.assertTeamMember(task.card.teamId, userId);

    const activeEntry =
      await this.timeEntryRepository.findActiveByUserId(userId);

    if (activeEntry?.taskId === taskId) {
      throw new AppError(400, MENSAGENS.TIMER_JA_ATIVO);
    }

    const startedAt = new Date();

    if (activeEntry) {
      await this.timeEntryRepository.stopEntry(activeEntry, startedAt);
      await this.pauseWorkForStoppedEntry(
        activeEntry.taskId,
        activeEntry.cardId,
        userId,
      );
    }

    await this.absenceService.endCoveringAbsenceAt(userId, startedAt);

    const entry = await this.timeEntryRepository.startTaskTimer({
      taskId,
      userId,
      startedAt,
    });

    const marked = await this.taskRepository.updateStatusIfOpen(
      taskId,
      'IN_PROGRESS',
    );

    // The task was closed between the guard above and this write.
    if (marked.count === 0) {
      await this.timeEntryRepository.deleteById(entry.id);
      throw new AppError(400, MENSAGENS.TAREFA_TIMER_STATUS_INVALIDO);
    }

    return {
      timeEntry: toTimeEntrySummary(entry),
      task: {
        id: task.id,
        title: task.title,
        teamId: task.card.teamId,
        projectId: task.card.id,
        projectTitle: task.card.title,
      },
    };
  }

  async pauseActiveTimer(userId: string): Promise<TimeEntrySummary> {
    const activeEntry =
      await this.timeEntryRepository.findActiveByUserId(userId);

    if (!activeEntry) {
      throw new AppError(404, MENSAGENS.NAO_ENCONTRADO);
    }

    const stopped = await this.timeEntryRepository.stopEntry(
      activeEntry,
      new Date(),
    );

    await this.pauseWorkForStoppedEntry(
      activeEntry.taskId,
      activeEntry.cardId,
      userId,
    );

    return toTimeEntrySummary(stopped);
  }

  async listTaskTimeEntries(
    projectId: string,
    taskId: string,
    userId: string,
    options: { date?: string; page: number; pageSize: number },
  ): Promise<PaginatedTaskTimeEntries> {
    const task = await this.taskRepository.findById(taskId);

    if (
      !task ||
      task.cardId !== projectId ||
      !task.card ||
      task.card.type !== 'PROJECT'
    ) {
      throw new AppError(404, MENSAGENS.NAO_ENCONTRADO);
    }

    await this.assertTeamReader(task.card.teamId, userId);

    const skip = (options.page - 1) * options.pageSize;

    const [entries, total] = await Promise.all([
      this.timeEntryRepository.findByTaskId(taskId, {
        date: options.date,
        skip,
        take: options.pageSize,
      }),
      this.timeEntryRepository.countByTaskId(taskId, options.date),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / options.pageSize);

    return {
      timeEntries: entries.map(toTaskTimeEntrySummary),
      pagination: {
        page: options.page,
        pageSize: options.pageSize,
        total,
        totalPages,
      },
    };
  }

  async listActivityTimeEntries(
    teamId: string,
    activityId: string,
    userId: string,
    options: { date?: string; page: number; pageSize: number },
  ): Promise<PaginatedTaskTimeEntries> {
    await this.assertTeamReader(teamId, userId);

    const card = await this.cardRepository.findActivityById(activityId);

    if (!card || card.teamId !== teamId || card.type !== 'ACTIVITY') {
      throw new AppError(404, MENSAGENS.NAO_ENCONTRADO);
    }

    const skip = (options.page - 1) * options.pageSize;

    const [entries, total] = await Promise.all([
      this.timeEntryRepository.findByCardId(activityId, {
        date: options.date,
        skip,
        take: options.pageSize,
      }),
      this.timeEntryRepository.countByCardId(activityId, options.date),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / options.pageSize);

    return {
      timeEntries: entries.map(toTaskTimeEntrySummary),
      pagination: {
        page: options.page,
        pageSize: options.pageSize,
        total,
        totalPages,
      },
    };
  }

  async updateTaskTimeEntry(
    projectId: string,
    taskId: string,
    timeEntryId: string,
    userId: string,
    startedAt: string,
    endedAt: string | null,
  ): Promise<TaskTimeEntrySummary> {
    const actor = await this.userRepository.findById(userId);

    if (!actor || !actor.active || actor.role !== UserRole.ADMIN) {
      throw new AppError(403, MENSAGENS.PROIBIDO);
    }

    const entry = await this.timeEntryRepository.findById(timeEntryId);

    if (
      !entry ||
      entry.taskId !== taskId ||
      !entry.task ||
      entry.task.cardId !== projectId ||
      entry.task.card.type !== 'PROJECT'
    ) {
      throw new AppError(404, MENSAGENS.NAO_ENCONTRADO);
    }

    if (entry.userId !== userId) {
      throw new AppError(403, MENSAGENS.PROIBIDO);
    }

    await this.assertTeamMember(entry.task.card.teamId, userId);

    const startedAtDate = new Date(startedAt);
    const endedAtDate = endedAt ? new Date(endedAt) : null;

    if (
      endedAtDate &&
      startedAtDate.getTime() >= endedAtDate.getTime()
    ) {
      throw new AppError(400, MENSAGENS.REQUISICAO_INVALIDA);
    }

    const updated = await this.timeEntryRepository.updateDates(
      timeEntryId,
      startedAtDate,
      endedAtDate,
    );

    await this.pauseWorkForStoppedEntry(taskId, null, userId);

    return toTaskTimeEntrySummary(updated);
  }

  async listUserTimeEntries(
    userId: string,
    options: { date?: string; page: number; pageSize: number },
  ): Promise<PaginatedUserTimeEntries> {
    const skip = (options.page - 1) * options.pageSize;

    const [entries, total] = await Promise.all([
      this.timeEntryRepository.findByUserId(userId, {
        date: options.date,
        skip,
        take: options.pageSize,
      }),
      this.timeEntryRepository.countByUserId(userId, options.date),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / options.pageSize);

    return {
      timeEntries: entries
        .map(mapUserTimeEntry)
        .filter((entry): entry is UserTimeEntrySummary => entry !== null),
      pagination: {
        page: options.page,
        pageSize: options.pageSize,
        total,
        totalPages,
      },
    };
  }

  async listTeamTimeEntries(
    teamId: string,
    userId: string,
    options: {
      date?: string;
      page: number;
      pageSize: number;
      userId?: string;
      activeOnly?: boolean;
    },
  ): Promise<PaginatedTeamTimeEntries> {
    const membership = await this.assertTeamReader(teamId, userId);

    if (membership.role !== TeamRole.ADMIN) {
      throw new AppError(403, MENSAGENS.PROIBIDO);
    }

    const skip = (options.page - 1) * options.pageSize;
    const filters = {
      date: options.date,
      userId: options.userId,
      activeOnly: options.activeOnly,
    };

    const [entries, total] = await Promise.all([
      this.timeEntryRepository.findByTeamId(teamId, {
        ...filters,
        skip,
        take: options.pageSize,
      }),
      this.timeEntryRepository.countByTeamId(teamId, filters),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / options.pageSize);

    return {
      timeEntries: entries
        .map(mapTeamTimeEntry)
        .filter((entry): entry is TeamTimeEntrySummary => entry !== null),
      pagination: {
        page: options.page,
        pageSize: options.pageSize,
        total,
        totalPages,
      },
    };
  }

  async getRecentWorkItems(
    userId: string,
    limit = 8,
  ): Promise<RecentWorkItem[]> {
    const entries = await this.timeEntryRepository.findRecentByUserId(userId);
    const seen = new Set<string>();
    const items: RecentWorkItem[] = [];

    for (const entry of entries) {
      const item = mapRecentEntry(entry);

      if (!item) {
        continue;
      }

      const key = item.kind === 'TASK' ? `task:${item.id}` : `card:${item.id}`;

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      items.push(item);

      if (items.length >= limit) {
        break;
      }
    }

    return items;
  }

  async getDayDashboard(userId: string, date?: string): Promise<DayDashboard> {
    const targetDate = date ?? formatDateKey(new Date());
    const { dayStart, dayEnd } = parseDayBounds(targetDate);
    const now = new Date();

    const previousDate = shiftDateKey(targetDate, -1);
    const { dayStart: prevStart, dayEnd: prevEnd } =
      parseDayBounds(previousDate);

    const [entries, previousEntries, absencePeriods] = await Promise.all([
      this.timeEntryRepository.findOverlappingDay(userId, dayStart, dayEnd),
      this.timeEntryRepository.findOverlappingDay(userId, prevStart, prevEnd),
      this.absenceService.findOverlappingForUsers([userId], dayStart, dayEnd),
    ]);

    let loggedSeconds = 0;
    const categories = new Set<string>();

    for (const entry of entries) {
      const entryEnd = entry.endedAt ?? now;
      loggedSeconds += getOverlapSeconds(
        entry.startedAt,
        entryEnd,
        dayStart,
        dayEnd,
      );

      const key = getWorkItemKey(entry);

      if (key) {
        categories.add(key);
      }
    }

    let previousLoggedSeconds = 0;

    for (const entry of previousEntries) {
      const entryEnd = entry.endedAt ?? now;
      previousLoggedSeconds += getOverlapSeconds(
        entry.startedAt,
        entryEnd,
        prevStart,
        prevEnd,
      );
    }

    const changePercent =
      previousLoggedSeconds > 0
        ? Math.round(
            ((loggedSeconds - previousLoggedSeconds) / previousLoggedSeconds) *
              100,
          )
        : null;

    const blocks = entries
      .map((entry) => mapDayEntryToBlock(entry, dayStart, dayEnd, now))
      .filter((block): block is DayTimelineBlock => block !== null);
    const absences = mapAbsencesToDayBlocks(
      absencePeriods,
      dayStart,
      dayEnd,
      now,
    );

    return {
      date: targetDate,
      stats: {
        loggedSeconds,
        changePercent,
        uniqueCategories: categories.size,
      },
      blocks,
      absences,
    };
  }

  async getTeamDayDashboard(
    teamId: string,
    userId: string,
    date?: string,
  ): Promise<TeamDayDashboard> {
    const membership = await this.assertTeamReader(teamId, userId);
    assertTeamAdminOrFlag(
      membership.role,
      membership.team.membersCanViewTimeline,
    );

    const targetDate = date ?? formatDateKey(new Date());
    const { dayStart, dayEnd } = parseDayBounds(targetDate);
    const now = new Date();

    const previousDate = shiftDateKey(targetDate, -1);
    const { dayStart: prevStart, dayEnd: prevEnd } =
      parseDayBounds(previousDate);
    const memberIds = membership.team.members.map((member) => member.user.id);

    const [entries, previousEntries, absencePeriods] = await Promise.all([
      this.timeEntryRepository.findOverlappingDayByTeamId(
        teamId,
        dayStart,
        dayEnd,
      ),
      this.timeEntryRepository.findOverlappingDayByTeamId(
        teamId,
        prevStart,
        prevEnd,
      ),
      this.absenceService.findOverlappingForUsers(memberIds, dayStart, dayEnd),
    ]);

    return assembleTeamDayDashboard(
      targetDate,
      entries,
      previousEntries,
      absencePeriods,
      dayStart,
      dayEnd,
      prevStart,
      prevEnd,
      now,
    );
  }

  /**
   * Whose teams the home timeline shows: the caller's own; for a supervisor
   * opting in, also the teams of the leaders below them, or just one of those
   * (or their own) when `leaderId` is picked. Any other `leaderId` is refused.
   */
  private async resolveTeamsDayOwnerIds(
    userId: string,
    { leaderId, includeSupervisedLeaders }: TeamsDayScope,
  ): Promise<string[]> {
    if (leaderId === userId) {
      return [userId];
    }

    if (!includeSupervisedLeaders || !this.hierarchyRepository) {
      if (leaderId) throw new AppError(403, MENSAGENS.PROIBIDO);
      return [userId];
    }

    const user = await this.userRepository.findById(userId);

    if (!user?.active || user.role !== UserRole.SUPERVISOR) {
      if (leaderId) throw new AppError(403, MENSAGENS.PROIBIDO);
      return [userId];
    }

    const leaderIds =
      await this.hierarchyRepository.findLeaderUserIdsOfSupervisor(
        toHierarchyPerson(user),
      );

    if (leaderId) {
      if (!leaderIds.includes(leaderId)) {
        throw new AppError(403, MENSAGENS.PROIBIDO);
      }
      return [leaderId];
    }

    return [userId, ...leaderIds];
  }

  async getAdminTeamsDayDashboard(
    userId: string,
    date?: string,
    teamId?: string,
    memberUserId?: string,
    scope: TeamsDayScope = {},
  ): Promise<AdminTeamsDayDashboard> {
    const ownerIds = await this.resolveTeamsDayOwnerIds(userId, scope);
    const seenTeamIds = new Set<string>();
    // A team admined by both the supervisor and a leader shows up once.
    const memberships = (
      await this.teamRepository.findMembershipsByUserIds(ownerIds, {
        active: true,
        adminOnly: true,
      })
    ).filter((membership) => {
      if (seenTeamIds.has(membership.team.id)) return false;
      seenTeamIds.add(membership.team.id);
      return true;
    });
    const teams = memberships
      .map((membership) => ({
        id: membership.team.id,
        name: membership.team.name,
      }))
      .sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));

    const selectedMemberships = teamId
      ? memberships.filter((membership) => membership.team.id === teamId)
      : memberships;

    if (teamId && selectedMemberships.length === 0) {
      throw new AppError(403, MENSAGENS.PROIBIDO);
    }

    const targetDate = date ?? formatDateKey(new Date());
    const teamNameById = new Map(teams.map((team) => [team.id, team.name]));
    const membersById = new Map<
      string,
      { userId: string; userName: string }
    >();
    const adminIds = new Set<string>();

    for (const membership of selectedMemberships) {
      for (const member of membership.team.members) {
        if (member.role === TeamRole.ADMIN) {
          adminIds.add(member.user.id);
        }
      }
    }

    for (const membership of selectedMemberships) {
      for (const member of membership.team.members) {
        if (
          member.role !== TeamRole.MEMBER ||
          adminIds.has(member.user.id) ||
          membersById.has(member.user.id)
        ) {
          continue;
        }

        membersById.set(member.user.id, {
          userId: member.user.id,
          userName: member.user.name,
        });
      }
    }

    let targetedMember: { userId: string; userName: string } | null = null;

    if (memberUserId) {
      for (const membership of selectedMemberships) {
        const member = membership.team.members.find(
          (item) => item.user.id === memberUserId,
        );

        if (member) {
          targetedMember = {
            userId: member.user.id,
            userName: member.user.name,
          };
          break;
        }
      }

      membersById.clear();

      if (targetedMember) {
        membersById.set(targetedMember.userId, targetedMember);
      }
    }

    const members = [...membersById.values()].sort((left, right) =>
      left.userName.localeCompare(right.userName, 'pt-BR'),
    );

    if (selectedMemberships.length === 0 || (memberUserId && !targetedMember)) {
      return {
        date: targetDate,
        stats: {
          loggedSeconds: 0,
          changePercent: null,
          activeMembers: 0,
        },
        blocks: [],
        absences: [],
        teams,
        members,
      };
    }

    const { dayStart, dayEnd } = parseDayBounds(targetDate);
    const now = new Date();
    const previousDate = shiftDateKey(targetDate, -1);
    const { dayStart: prevStart, dayEnd: prevEnd } =
      parseDayBounds(previousDate);
    const selectedTeamIds = selectedMemberships.map(
      (membership) => membership.team.id,
    );

    if (targetedMember) {
      const allowedTeamIds = new Set(selectedTeamIds);
      const [entries, previousEntries, absencePeriods] = await Promise.all([
        this.timeEntryRepository.findOverlappingDay(
          targetedMember.userId,
          dayStart,
          dayEnd,
        ),
        this.timeEntryRepository.findOverlappingDay(
          targetedMember.userId,
          prevStart,
          prevEnd,
        ),
        this.absenceService.findOverlappingForUsers(
          [targetedMember.userId],
          dayStart,
          dayEnd,
        ),
      ]);

      const dashboard = assembleTeamDayDashboard(
        targetDate,
        toTeamDayEntriesForUser(entries, targetedMember, allowedTeamIds),
        toTeamDayEntriesForUser(
          previousEntries,
          targetedMember,
          allowedTeamIds,
        ),
        absencePeriods,
        dayStart,
        dayEnd,
        prevStart,
        prevEnd,
        now,
        teamNameById,
      );

      return {
        ...dashboard,
        teams,
        members,
      };
    }

    const memberIds = members.map((member) => member.userId);
    const memberIdSet = new Set(memberIds);
    const [entries, previousEntries, absencePeriods] = await Promise.all([
      this.timeEntryRepository.findOverlappingDayByTeamId(
        selectedTeamIds,
        dayStart,
        dayEnd,
      ),
      this.timeEntryRepository.findOverlappingDayByTeamId(
        selectedTeamIds,
        prevStart,
        prevEnd,
      ),
      this.absenceService.findOverlappingForUsers(memberIds, dayStart, dayEnd),
    ]);

    const dashboard = assembleTeamDayDashboard(
      targetDate,
      entries.filter((entry) => memberIdSet.has(entry.userId)),
      previousEntries.filter((entry) => memberIdSet.has(entry.userId)),
      absencePeriods,
      dayStart,
      dayEnd,
      prevStart,
      prevEnd,
      now,
      teamNameById,
    );

    return {
      ...dashboard,
      teams,
      members,
    };
  }

  /**
   * Admin panel: the day timeline of one person, with every entry they logged
   * whatever the team, not bound to a leader's teams.
   */
  async getAdminUserDayDashboard(
    userId: string,
    date?: string,
  ): Promise<AdminTeamsDayDashboard> {
    const user = await this.userRepository.findById(userId);

    if (!user) {
      throw new AppError(404, MENSAGENS.USUARIO_NAO_ENCONTRADO);
    }

    const member = { userId: user.id, userName: user.name };
    const targetDate = date ?? formatDateKey(new Date());
    const { dayStart, dayEnd } = parseDayBounds(targetDate);
    const now = new Date();
    const previousDate = shiftDateKey(targetDate, -1);
    const { dayStart: prevStart, dayEnd: prevEnd } =
      parseDayBounds(previousDate);

    const [entries, previousEntries, absencePeriods] = await Promise.all([
      this.timeEntryRepository.findOverlappingDay(user.id, dayStart, dayEnd),
      this.timeEntryRepository.findOverlappingDay(user.id, prevStart, prevEnd),
      this.absenceService.findOverlappingForUsers([user.id], dayStart, dayEnd),
    ]);

    const teamIds = [
      ...new Set(
        entries
          .map(resolveDayEntryTeamId)
          .filter((teamId): teamId is string => teamId !== null),
      ),
    ];
    const teams = (
      teamIds.length > 0
        ? await this.teamRepository.findNamesByIds(teamIds)
        : []
    ).sort((left, right) => left.name.localeCompare(right.name, 'pt-BR'));

    const dashboard = assembleTeamDayDashboard(
      targetDate,
      toTeamDayEntriesForUser(entries, member),
      toTeamDayEntriesForUser(previousEntries, member),
      absencePeriods,
      dayStart,
      dayEnd,
      prevStart,
      prevEnd,
      now,
      new Map(teams.map((team) => [team.id, team.name])),
    );

    return {
      ...dashboard,
      teams,
      members: [member],
    };
  }
}
