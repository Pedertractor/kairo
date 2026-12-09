import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CollectiveLeaveAnswer,
  UserRole,
  type CollectiveLeave,
  type User,
} from '../generated/client.js';
import { zonedDateTimeToUtc } from '../utils/app-timezone.js';
import { computeCollectiveLeaveDeparture } from '../utils/collective-leave.js';
import { AppError } from '../utils/errors.js';
import { MENSAGENS } from '../utils/response.js';
import { CollectiveLeaveService } from './collective-leave.service.js';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    employeeId: 'emp-1',
    name: 'Ana',
    unit: 'TRACTOR',
    cardNumber: '100',
    passwordHash: 'hash',
    authVersion: 0,
    production: false,
    role: UserRole.USER,
    active: true,
    firstLogin: false,
    absent: false,
    absencesSeenAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function makeLeave(overrides: Partial<CollectiveLeave> = {}): CollectiveLeave {
  return {
    id: 'leave-1',
    title: 'Férias coletivas 2026',
    lastWorkDay: '2026-12-19',
    defaultReturnDay: '2027-01-05',
    fallbackDepartureMinutes: 17 * 60 + 48,
    active: true,
    createdById: 'admin-1',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

const at = (day: string, hour = 0, minute = 0) =>
  zonedDateTimeToUtc(day, hour, minute);

type Response = {
  id: string;
  collectiveLeaveId: string;
  userId: string;
  answer: CollectiveLeaveAnswer;
  returnDay: string | null;
  absencePeriodId: string | null;
  respondedAt: Date;
};

function createService(options?: {
  users?: User[];
  leave?: CollectiveLeave | null;
  now?: Date;
  shifts?: Array<{ userId: string; startMinutes: number; endMinutes: number }>;
  absences?: Array<{ userId: string; startedAt: Date; endedAt: Date | null }>;
  responses?: Response[];
  createPeriodError?: Error;
  uniqueViolationOnCreate?: boolean;
}) {
  const users = new Map(
    (options?.users ?? [makeUser()]).map((user) => [user.id, user]),
  );
  const leave = options?.leave === undefined ? makeLeave() : options.leave;
  const responses: Response[] = [...(options?.responses ?? [])];
  const createdPeriods: Array<{
    userId: string;
    startDate?: string;
    endDate?: string | null;
    createdById: string;
    skipBusinessRules?: boolean;
  }> = [];
  const deletedResponses: string[] = [];
  const absencePeriods = new Map<
    string,
    { id: string; startedAt: Date; endedAt: Date | null }
  >();

  const repository = {
    findAll: async () => [],
    findById: async (id: string) => (leave && leave.id === id ? leave : null),
    findActive: async () => (leave?.active ? leave : null),
    create: async () => leave!,
    update: async () => leave!,
    delete: async () => leave!,
    activate: async () => {},
    deactivate: async () => leave!,
    countResponses: async () => responses.length,
    findResponse: async (leaveId: string, userId: string) =>
      responses.find(
        (response) =>
          response.collectiveLeaveId === leaveId && response.userId === userId,
      ) ?? null,
    findResponses: async (leaveId: string) =>
      responses
        .filter((response) => response.collectiveLeaveId === leaveId)
        .map((response) => {
          const user = users.get(response.userId)!;
          return {
            ...response,
            user: {
              id: user.id,
              name: user.name,
              employeeId: user.employeeId,
              role: user.role,
            },
            absencePeriod: response.absencePeriodId
              ? (absencePeriods.get(response.absencePeriodId) ?? null)
              : null,
          };
        }),
    createResponse: async (data: {
      collectiveLeaveId: string;
      userId: string;
      answer: CollectiveLeaveAnswer;
      returnDay: string | null;
    }) => {
      if (
        options?.uniqueViolationOnCreate ||
        responses.some(
          (response) =>
            response.collectiveLeaveId === data.collectiveLeaveId &&
            response.userId === data.userId,
        )
      ) {
        throw Object.assign(new Error('Unique constraint failed'), {
          code: 'P2002',
        });
      }

      const response: Response = {
        id: `response-${responses.length + 1}`,
        absencePeriodId: null,
        respondedAt: new Date(),
        ...data,
      };
      responses.push(response);
      return response;
    },
    linkAbsence: async (responseId: string, absencePeriodId: string) => {
      const response = responses.find((item) => item.id === responseId)!;
      response.absencePeriodId = absencePeriodId;
      return response;
    },
    deleteResponse: async (responseId: string) => {
      deletedResponses.push(responseId);
      const index = responses.findIndex((item) => item.id === responseId);
      const [removed] = responses.splice(index, 1);
      return removed;
    },
    findEligibleUsers: async () =>
      [...users.values()]
        .filter((user) => user.active && !user.production)
        .map((user) => ({
          id: user.id,
          name: user.name,
          employeeId: user.employeeId,
          role: user.role,
        })),
  };

  const service = new CollectiveLeaveService(
    repository as never,
    { findById: async (id: string) => users.get(id) ?? null },
    {
      findValidOnDayForUsers: async (userIds: string[]) =>
        (options?.shifts ?? [])
          .filter((shift) => userIds.includes(shift.userId))
          .map((shift, index) => ({
            id: `shift-${index}`,
            startedAt: new Date('2026-01-01T00:00:00.000Z'),
            endedAt: null,
            source: 'API' as const,
            ...shift,
          })),
    },
    {
      findOverlappingRange: async (
        userIds: string[],
        rangeStart: Date,
        rangeEnd: Date,
      ) =>
        (options?.absences ?? [])
          .filter(
            (absence) =>
              userIds.includes(absence.userId) &&
              absence.startedAt < rangeEnd &&
              (absence.endedAt === null || absence.endedAt > rangeStart),
          )
          .map((absence, index) => ({
            id: `absence-${index}`,
            user: { name: users.get(absence.userId)?.name ?? '' },
            ...absence,
          })),
    },
    {
      createPeriod: async (userId, periodOptions) => {
        if (options?.createPeriodError) {
          throw options.createPeriodError;
        }

        createdPeriods.push({ userId, ...periodOptions });
        const id = `period-${createdPeriods.length}`;
        absencePeriods.set(id, {
          id,
          startedAt: new Date(periodOptions.startDate!),
          endedAt: periodOptions.endDate ? new Date(periodOptions.endDate) : null,
        });
        return { user: users.get(userId)!, periodId: id };
      },
    },
    () => options?.now ?? at('2026-12-10', 9),
  );

  return { service, responses, createdPeriods, deletedResponses };
}

async function assertAppError(
  promise: Promise<unknown>,
  statusCode: number,
  message: string,
) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof AppError);
    assert.equal(error.statusCode, statusCode);
    assert.equal(error.message, message);
    return true;
  });
}

describe('computeCollectiveLeaveDeparture', () => {
  it('leaves at the end of a day shift on the last work day', () => {
    assert.deepEqual(
      computeCollectiveLeaveDeparture('2026-12-19', { startMinutes: 375, endMinutes: 903 }, 0),
      at('2026-12-19', 15, 3),
    );
  });

  it('leaves the next morning when the shift crosses midnight', () => {
    assert.deepEqual(
      computeCollectiveLeaveDeparture('2026-12-19', { startMinutes: 22 * 60, endMinutes: 6 * 60 }, 0),
      at('2026-12-20', 6, 0),
    );
  });

  it('uses the fallback time when the user has no shift', () => {
    assert.deepEqual(
      computeCollectiveLeaveDeparture('2026-12-19', null, 17 * 60 + 48),
      at('2026-12-19', 17, 48),
    );
  });
});

describe('CollectiveLeaveService.getPendingForUser', () => {
  it('asks an eligible user, with the departure taken from their shift', async () => {
    const { service } = createService({
      shifts: [{ userId: 'user-1', startMinutes: 6 * 60, endMinutes: 15 * 60 }],
    });

    const pending = await service.getPendingForUser('user-1');

    assert.deepEqual(pending, {
      id: 'leave-1',
      title: 'Férias coletivas 2026',
      lastWorkDay: '2026-12-19',
      defaultReturnDay: '2027-01-05',
      departureAt: at('2026-12-19', 15).toISOString(),
      departureFromShift: true,
    });
  });

  it('asks leaders, supervisors and admins too', async () => {
    for (const role of [UserRole.LEADER, UserRole.SUPERVISOR, UserRole.ADMIN]) {
      const { service } = createService({ users: [makeUser({ role })] });
      assert.notEqual(await service.getPendingForUser('user-1'), null);
    }
  });

  it('never asks production accounts', async () => {
    const { service } = createService({
      users: [makeUser({ production: true })],
    });

    assert.equal(await service.getPendingForUser('user-1'), null);
  });

  it('stops asking once the user answered', async () => {
    const { service } = createService({
      responses: [
        {
          id: 'response-1',
          collectiveLeaveId: 'leave-1',
          userId: 'user-1',
          answer: CollectiveLeaveAnswer.DECLINED,
          returnDay: null,
          absencePeriodId: null,
          respondedAt: new Date(),
        },
      ],
    });

    assert.equal(await service.getPendingForUser('user-1'), null);
  });

  it('does not ask a user whose absence already covers part of the leave', async () => {
    const { service } = createService({
      absences: [
        { userId: 'user-1', startedAt: at('2026-12-22'), endedAt: at('2026-12-24') },
      ],
    });

    assert.equal(await service.getPendingForUser('user-1'), null);
  });

  it('still asks when the existing absence ends before the departure', async () => {
    const { service } = createService({
      absences: [
        { userId: 'user-1', startedAt: at('2026-12-19', 8), endedAt: at('2026-12-19', 10) },
      ],
    });

    assert.notEqual(await service.getPendingForUser('user-1'), null);
  });

  it('stops asking when the campaign is inactive or its return day has come', async () => {
    assert.equal(
      await createService({ leave: makeLeave({ active: false }) }).service.getPendingForUser('user-1'),
      null,
    );
    assert.equal(
      await createService({ now: at('2027-01-05') }).service.getPendingForUser('user-1'),
      null,
    );
  });
});

describe('CollectiveLeaveService.respond', () => {
  it('confirms with the default return day, creating the absence as the user', async () => {
    const { service, responses, createdPeriods } = createService({
      shifts: [{ userId: 'user-1', startMinutes: 6 * 60, endMinutes: 15 * 60 }],
    });

    const result = await service.respond('user-1', 'leave-1', { confirm: true });

    assert.deepEqual(result, { answer: CollectiveLeaveAnswer.CONFIRMED });
    assert.deepEqual(createdPeriods, [
      {
        userId: 'user-1',
        startDate: at('2026-12-19', 15).toISOString(),
        endDate: at('2027-01-05').toISOString(),
        createdById: 'user-1',
        skipBusinessRules: true,
      },
    ]);
    assert.equal(responses[0].returnDay, '2027-01-05');
    assert.equal(responses[0].absencePeriodId, 'period-1');
  });

  it('accepts a return day earlier or later than the default', async () => {
    for (const returnDay of ['2026-12-28', '2027-01-12']) {
      const { service, createdPeriods, responses } = createService();

      await service.respond('user-1', 'leave-1', { confirm: true, returnDay });

      assert.equal(createdPeriods[0].endDate, at(returnDay).toISOString());
      assert.equal(responses[0].returnDay, returnDay);
    }
  });

  it('rejects a return day that is not after the departure', async () => {
    const { service, createdPeriods } = createService({
      shifts: [{ userId: 'user-1', startMinutes: 22 * 60, endMinutes: 6 * 60 }],
    });

    await assertAppError(
      service.respond('user-1', 'leave-1', { confirm: true, returnDay: '2026-12-19' }),
      400,
      MENSAGENS.FERIAS_COLETIVAS_RETORNO_INVALIDO,
    );
    // The overnight shift ends on 20/12 at 06:00, after 00:00 of that day.
    await assertAppError(
      service.respond('user-1', 'leave-1', { confirm: true, returnDay: '2026-12-20' }),
      400,
      MENSAGENS.FERIAS_COLETIVAS_RETORNO_INVALIDO,
    );
    assert.equal(createdPeriods.length, 0);
  });

  it('records a decline without creating an absence', async () => {
    const { service, responses, createdPeriods } = createService();

    const result = await service.respond('user-1', 'leave-1', { confirm: false });

    assert.deepEqual(result, { answer: CollectiveLeaveAnswer.DECLINED });
    assert.equal(responses[0].answer, CollectiveLeaveAnswer.DECLINED);
    assert.equal(responses[0].returnDay, null);
    assert.equal(createdPeriods.length, 0);
  });

  it('answers only once, even on a double click', async () => {
    const { service, createdPeriods } = createService();

    await service.respond('user-1', 'leave-1', { confirm: true });
    await assertAppError(
      service.respond('user-1', 'leave-1', { confirm: true }),
      409,
      MENSAGENS.FERIAS_COLETIVAS_JA_RESPONDIDA,
    );
    assert.equal(createdPeriods.length, 1);
  });

  it('releases the answer and explains when the absence overlaps another one', async () => {
    const { service, responses, deletedResponses } = createService({
      createPeriodError: new AppError(400, MENSAGENS.AUSENCIA_SOBREPOSTA),
    });

    await assertAppError(
      service.respond('user-1', 'leave-1', { confirm: true, returnDay: '2027-01-12' }),
      400,
      MENSAGENS.FERIAS_COLETIVAS_SOBREPOSTA,
    );
    assert.equal(responses.length, 0);
    assert.deepEqual(deletedResponses, ['response-1']);
  });

  it('refuses answers for an inactive or finished campaign and from production accounts', async () => {
    await assertAppError(
      createService({ leave: makeLeave({ active: false }) }).service.respond('user-1', 'leave-1', { confirm: true }),
      400,
      MENSAGENS.FERIAS_COLETIVAS_INDISPONIVEL,
    );
    await assertAppError(
      createService({ now: at('2027-01-06') }).service.respond('user-1', 'leave-1', { confirm: false }),
      400,
      MENSAGENS.FERIAS_COLETIVAS_INDISPONIVEL,
    );
    await assertAppError(
      createService({ users: [makeUser({ production: true })] }).service.respond('user-1', 'leave-1', { confirm: true }),
      403,
      MENSAGENS.PROIBIDO,
    );
  });
});

describe('CollectiveLeaveService admin', () => {
  it('rejects a default return day that is not after the last work day', async () => {
    const { service } = createService();

    await assertAppError(
      service.create('admin-1', {
        title: 'Férias',
        lastWorkDay: '2026-12-19',
        defaultReturnDay: '2026-12-19',
        fallbackDepartureTime: '17:48',
      }),
      400,
      MENSAGENS.FERIAS_COLETIVAS_PERIODO_INVALIDO,
    );
  });

  it('does not let a campaign with answers be edited or deleted', async () => {
    const { service } = createService();
    await service.respond('user-1', 'leave-1', { confirm: false });
    const input = {
      title: 'Férias',
      lastWorkDay: '2026-12-19',
      defaultReturnDay: '2027-01-05',
      fallbackDepartureTime: '17:48',
    };

    await assertAppError(service.update('leave-1', input), 400, MENSAGENS.FERIAS_COLETIVAS_COM_RESPOSTAS);
    await assertAppError(service.remove('leave-1'), 400, MENSAGENS.FERIAS_COLETIVAS_COM_RESPOSTAS);
  });

  it('does not activate a campaign whose return day has passed', async () => {
    const { service } = createService({ now: at('2027-01-05', 8) });

    await assertAppError(service.activate('leave-1'), 400, MENSAGENS.FERIAS_COLETIVAS_ENCERRADA);
  });

  it('reports every eligible user with their situation', async () => {
    const users = [
      makeUser({ id: 'u-confirmed', name: 'Bia' }),
      makeUser({ id: 'u-changed', name: 'Caio' }),
      makeUser({ id: 'u-declined', name: 'Duda' }),
      makeUser({ id: 'u-pending', name: 'Eva' }),
      makeUser({ id: 'u-absent', name: 'Fábio' }),
      makeUser({ id: 'u-production', name: 'Gil', production: true }),
    ];
    const { service } = createService({
      users,
      absences: [
        { userId: 'u-absent', startedAt: at('2026-12-15'), endedAt: at('2027-01-10') },
      ],
    });
    await service.respond('u-confirmed', 'leave-1', { confirm: true });
    await service.respond('u-changed', 'leave-1', { confirm: true, returnDay: '2027-01-08' });
    await service.respond('u-declined', 'leave-1', { confirm: false });

    const report = await service.report('leave-1');
    const statusByUser = Object.fromEntries(
      report.rows.map((row) => [row.userId, row.status]),
    );

    assert.deepEqual(statusByUser, {
      'u-confirmed': 'CONFIRMED',
      'u-changed': 'CONFIRMED',
      'u-declined': 'DECLINED',
      'u-pending': 'PENDING',
      'u-absent': 'HAS_ABSENCE',
    });
    assert.deepEqual(report.summary, {
      total: 5,
      CONFIRMED: 2,
      DECLINED: 1,
      PENDING: 1,
      HAS_ABSENCE: 1,
    });
    const changed = report.rows.find((row) => row.userId === 'u-changed')!;
    assert.equal(changed.returnChanged, true);
    assert.equal(changed.absence?.endedAt, at('2027-01-08').toISOString());
    assert.equal(
      report.rows.find((row) => row.userId === 'u-confirmed')!.returnChanged,
      false,
    );
  });
});
