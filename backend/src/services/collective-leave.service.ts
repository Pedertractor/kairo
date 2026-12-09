import {
  CollectiveLeaveAnswer,
  type CollectiveLeave,
  type UserRole,
} from '../generated/client.js';
import type { AbsenceRepository } from '../repositories/absence.repository.js';
import type {
  CollectiveLeaveData,
  CollectiveLeaveRepository,
} from '../repositories/collective-leave.repository.js';
import type { ShiftRepository } from '../repositories/shift.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import type { AbsenceService } from './absence.service.js';
import { isDateKey, parseDayBounds } from '../utils/app-timezone.js';
import {
  computeCollectiveLeaveDeparture,
  computeCollectiveLeaveReturn,
} from '../utils/collective-leave.js';
import { AppError } from '../utils/errors.js';
import { MENSAGENS } from '../utils/response.js';
import { formatMinutesToTime, parseTimeToMinutes } from '../utils/shift.js';

export interface CollectiveLeaveInput {
  title: string;
  lastWorkDay: string;
  defaultReturnDay: string;
  /** HH:mm */
  fallbackDepartureTime: string;
}

export interface CollectiveLeaveListItem {
  id: string;
  title: string;
  lastWorkDay: string;
  defaultReturnDay: string;
  fallbackDepartureTime: string;
  active: boolean;
  /** Users can still answer: active and the default return day has not come. */
  open: boolean;
  responsesCount: number;
  createdByName: string;
  createdAt: string;
}

export interface PendingCollectiveLeave {
  id: string;
  title: string;
  lastWorkDay: string;
  defaultReturnDay: string;
  departureAt: string;
  /** False when the user has no shift and the fallback time was used. */
  departureFromShift: boolean;
}

export type CollectiveLeaveReportStatus =
  | 'CONFIRMED'
  | 'DECLINED'
  | 'PENDING'
  | 'HAS_ABSENCE';

export interface CollectiveLeaveReportRow {
  userId: string;
  name: string;
  employeeId: string;
  role: UserRole;
  status: CollectiveLeaveReportStatus;
  departureAt: string;
  returnDay: string | null;
  returnChanged: boolean;
  respondedAt: string | null;
  absence: { startedAt: string; endedAt: string | null } | null;
  /** Confirmed, but the absence it created was deleted afterwards. */
  absenceRemoved: boolean;
}

export interface CollectiveLeaveReport {
  collectiveLeave: CollectiveLeaveListItem;
  summary: Record<CollectiveLeaveReportStatus, number> & { total: number };
  rows: CollectiveLeaveReportRow[];
}

type Repository = Pick<
  CollectiveLeaveRepository,
  | 'findAll'
  | 'findById'
  | 'findActive'
  | 'create'
  | 'update'
  | 'delete'
  | 'activate'
  | 'deactivate'
  | 'countResponses'
  | 'findResponse'
  | 'findResponses'
  | 'createResponse'
  | 'linkAbsence'
  | 'deleteResponse'
  | 'findEligibleUsers'
>;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function toListItem(
  leave: CollectiveLeave,
  extra: { responsesCount: number; createdByName: string },
  now: Date,
): CollectiveLeaveListItem {
  return {
    id: leave.id,
    title: leave.title,
    lastWorkDay: leave.lastWorkDay,
    defaultReturnDay: leave.defaultReturnDay,
    fallbackDepartureTime: formatMinutesToTime(leave.fallbackDepartureMinutes),
    active: leave.active,
    open: isOpen(leave, now),
    responsesCount: extra.responsesCount,
    createdByName: extra.createdByName,
    createdAt: leave.createdAt.toISOString(),
  };
}

/** Users are asked from activation until 00:00 of the default return day. */
function isOpen(leave: CollectiveLeave, now: Date): boolean {
  return (
    leave.active &&
    now.getTime() < computeCollectiveLeaveReturn(leave.defaultReturnDay).getTime()
  );
}

function overlaps(
  period: { startedAt: Date; endedAt: Date | null },
  start: Date,
  end: Date,
): boolean {
  return (
    period.startedAt.getTime() < end.getTime() &&
    (period.endedAt === null || period.endedAt.getTime() > start.getTime())
  );
}

export class CollectiveLeaveService {
  constructor(
    private readonly repository: Repository,
    private readonly userRepository: Pick<UserRepository, 'findById'>,
    private readonly shiftRepository: Pick<
      ShiftRepository,
      'findValidOnDayForUsers'
    >,
    private readonly absenceRepository: Pick<
      AbsenceRepository,
      'findOverlappingRange'
    >,
    private readonly absenceService: Pick<AbsenceService, 'createPeriod'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(): Promise<CollectiveLeaveListItem[]> {
    const now = this.now();
    const leaves = await this.repository.findAll();

    return leaves.map((leave) =>
      toListItem(
        leave,
        {
          responsesCount: leave._count.responses,
          createdByName: leave.createdBy.name,
        },
        now,
      ),
    );
  }

  async create(actorUserId: string, input: CollectiveLeaveInput) {
    const data = this.parseInput(input);
    await this.repository.create({ ...data, createdById: actorUserId });
    return this.list();
  }

  async update(id: string, input: CollectiveLeaveInput) {
    await this.getLeave(id);
    await this.ensureNoResponses(id);
    await this.repository.update(id, this.parseInput(input));
    return this.list();
  }

  async remove(id: string) {
    await this.getLeave(id);
    await this.ensureNoResponses(id);
    await this.repository.delete(id);
    return this.list();
  }

  async activate(id: string) {
    const leave = await this.getLeave(id);

    if (
      this.now().getTime() >=
      computeCollectiveLeaveReturn(leave.defaultReturnDay).getTime()
    ) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_ENCERRADA);
    }

    await this.repository.activate(id);
    return this.list();
  }

  async deactivate(id: string) {
    await this.getLeave(id);
    await this.repository.deactivate(id);
    return this.list();
  }

  async getPendingForUser(
    userId: string,
  ): Promise<PendingCollectiveLeave | null> {
    const user = await this.userRepository.findById(userId);

    if (!user || !user.active || user.production) {
      return null;
    }

    const leave = await this.repository.findActive();

    if (!leave || !isOpen(leave, this.now())) {
      return null;
    }

    if (await this.repository.findResponse(leave.id, userId)) {
      return null;
    }

    const departure = (await this.departuresFor(leave, [userId])).get(userId)!;
    const defaultReturnAt = computeCollectiveLeaveReturn(leave.defaultReturnDay);
    const existing = await this.absenceRepository.findOverlappingRange(
      [userId],
      departure.at,
      defaultReturnAt,
    );

    // Someone already registered this absence (e.g. the leader): nothing to ask.
    if (existing.some((period) => overlaps(period, departure.at, defaultReturnAt))) {
      return null;
    }

    return {
      id: leave.id,
      title: leave.title,
      lastWorkDay: leave.lastWorkDay,
      defaultReturnDay: leave.defaultReturnDay,
      departureAt: departure.at.toISOString(),
      departureFromShift: departure.fromShift,
    };
  }

  async respond(
    userId: string,
    leaveId: string,
    input: { confirm: boolean; returnDay?: string },
  ): Promise<{ answer: CollectiveLeaveAnswer }> {
    const user = await this.userRepository.findById(userId);

    if (!user || !user.active || user.production) {
      throw new AppError(403, MENSAGENS.PROIBIDO);
    }

    const leave = await this.repository.findById(leaveId);

    if (!leave || !isOpen(leave, this.now())) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_INDISPONIVEL);
    }

    if (!input.confirm) {
      await this.reserveResponse(leave.id, userId, CollectiveLeaveAnswer.DECLINED, null);
      return { answer: CollectiveLeaveAnswer.DECLINED };
    }

    const returnDay = input.returnDay ?? leave.defaultReturnDay;

    if (!isDateKey(returnDay) || returnDay <= leave.lastWorkDay) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_RETORNO_INVALIDO);
    }

    const departure = (await this.departuresFor(leave, [userId])).get(userId)!;
    const returnAt = computeCollectiveLeaveReturn(returnDay);

    if (returnAt.getTime() <= departure.at.getTime()) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_RETORNO_INVALIDO);
    }

    const response = await this.reserveResponse(
      leave.id,
      userId,
      CollectiveLeaveAnswer.CONFIRMED,
      returnDay,
    );

    try {
      // The dates come from the company, so the "past day needs a time entry"
      // rule does not apply; overlapping absences are still rejected.
      const { periodId } = await this.absenceService.createPeriod(userId, {
        startDate: departure.at.toISOString(),
        endDate: returnAt.toISOString(),
        createdById: userId,
        skipBusinessRules: true,
      });
      await this.repository.linkAbsence(response.id, periodId);
    } catch (error) {
      await this.repository.deleteResponse(response.id);

      if (
        error instanceof AppError &&
        error.message === MENSAGENS.AUSENCIA_SOBREPOSTA
      ) {
        throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_SOBREPOSTA);
      }

      throw error;
    }

    return { answer: CollectiveLeaveAnswer.CONFIRMED };
  }

  async report(id: string): Promise<CollectiveLeaveReport> {
    const leave = await this.getLeave(id);
    const [eligible, responses] = await Promise.all([
      this.repository.findEligibleUsers(),
      this.repository.findResponses(id),
    ]);
    const responsesByUser = new Map(
      responses.map((response) => [response.userId, response]),
    );
    // Responders who were later deactivated still show up in the report.
    const users = [
      ...eligible,
      ...responses
        .filter((response) => !eligible.some((user) => user.id === response.userId))
        .map((response) => response.user),
    ];
    const userIds = users.map((user) => user.id);
    const departures = await this.departuresFor(leave, userIds);
    const defaultReturnAt = computeCollectiveLeaveReturn(leave.defaultReturnDay);
    const unanswered = userIds.filter((userId) => !responsesByUser.has(userId));
    const earliestDeparture = Math.min(
      ...unanswered.map((userId) => departures.get(userId)!.at.getTime()),
    );
    const existing =
      unanswered.length > 0
        ? await this.absenceRepository.findOverlappingRange(
            unanswered,
            new Date(earliestDeparture),
            defaultReturnAt,
          )
        : [];

    const rows = users.map((user): CollectiveLeaveReportRow => {
      const departure = departures.get(user.id)!;
      const response = responsesByUser.get(user.id);
      const base = {
        userId: user.id,
        name: user.name,
        employeeId: user.employeeId,
        role: user.role,
        departureAt: departure.at.toISOString(),
      };

      if (!response) {
        const hasAbsence = existing.some(
          (period) =>
            period.userId === user.id &&
            overlaps(period, departure.at, defaultReturnAt),
        );

        return {
          ...base,
          status: hasAbsence ? 'HAS_ABSENCE' : 'PENDING',
          returnDay: null,
          returnChanged: false,
          respondedAt: null,
          absence: null,
          absenceRemoved: false,
        };
      }

      const confirmed = response.answer === CollectiveLeaveAnswer.CONFIRMED;

      return {
        ...base,
        status: confirmed ? 'CONFIRMED' : 'DECLINED',
        returnDay: response.returnDay,
        returnChanged:
          confirmed && response.returnDay !== leave.defaultReturnDay,
        respondedAt: response.respondedAt.toISOString(),
        absence: response.absencePeriod
          ? {
              startedAt: response.absencePeriod.startedAt.toISOString(),
              endedAt: response.absencePeriod.endedAt?.toISOString() ?? null,
            }
          : null,
        absenceRemoved: confirmed && response.absencePeriod === null,
      };
    });

    const summary = {
      total: rows.length,
      CONFIRMED: 0,
      DECLINED: 0,
      PENDING: 0,
      HAS_ABSENCE: 0,
    };

    for (const row of rows) {
      summary[row.status] += 1;
    }

    const createdBy = await this.userRepository.findById(leave.createdById);

    return {
      collectiveLeave: toListItem(
        leave,
        {
          responsesCount: responses.length,
          createdByName: createdBy?.name ?? '',
        },
        this.now(),
      ),
      summary,
      rows,
    };
  }

  private async departuresFor(
    leave: CollectiveLeave,
    userIds: string[],
  ): Promise<Map<string, { at: Date; fromShift: boolean }>> {
    const { dayStart, dayEnd } = parseDayBounds(leave.lastWorkDay);
    const shifts = await this.shiftRepository.findValidOnDayForUsers(
      userIds,
      dayStart,
      dayEnd,
    );
    const shiftByUser = new Map<string, (typeof shifts)[number]>();

    // Latest start first, so the first one per user wins.
    for (const shift of shifts) {
      if (!shiftByUser.has(shift.userId)) {
        shiftByUser.set(shift.userId, shift);
      }
    }

    return new Map(
      userIds.map((userId) => {
        const shift = shiftByUser.get(userId) ?? null;

        return [
          userId,
          {
            at: computeCollectiveLeaveDeparture(
              leave.lastWorkDay,
              shift,
              leave.fallbackDepartureMinutes,
            ),
            fromShift: shift !== null,
          },
        ];
      }),
    );
  }

  private async reserveResponse(
    leaveId: string,
    userId: string,
    answer: CollectiveLeaveAnswer,
    returnDay: string | null,
  ) {
    try {
      return await this.repository.createResponse({
        collectiveLeaveId: leaveId,
        userId,
        answer,
        returnDay,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError(409, MENSAGENS.FERIAS_COLETIVAS_JA_RESPONDIDA);
      }

      throw error;
    }
  }

  private parseInput(input: CollectiveLeaveInput): CollectiveLeaveData {
    if (
      !isDateKey(input.lastWorkDay) ||
      !isDateKey(input.defaultReturnDay) ||
      input.defaultReturnDay <= input.lastWorkDay
    ) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_PERIODO_INVALIDO);
    }

    const fallbackDepartureMinutes = parseTimeToMinutes(
      input.fallbackDepartureTime,
    );

    if (fallbackDepartureMinutes === null) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_HORARIO_INVALIDO);
    }

    return {
      title: input.title.trim(),
      lastWorkDay: input.lastWorkDay,
      defaultReturnDay: input.defaultReturnDay,
      fallbackDepartureMinutes,
    };
  }

  private async getLeave(id: string): Promise<CollectiveLeave> {
    const leave = await this.repository.findById(id);

    if (!leave) {
      throw new AppError(404, MENSAGENS.FERIAS_COLETIVAS_NAO_ENCONTRADA);
    }

    return leave;
  }

  private async ensureNoResponses(id: string) {
    if ((await this.repository.countResponses(id)) > 0) {
      throw new AppError(400, MENSAGENS.FERIAS_COLETIVAS_COM_RESPOSTAS);
    }
  }
}
