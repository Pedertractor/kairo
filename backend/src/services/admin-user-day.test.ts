import assert from 'node:assert/strict';
import { it } from 'node:test';
import { TimeEntryService } from './time-entry.service.js';
import { AppError } from '../utils/errors.js';

const DATE = '2026-12-03';

const card = (id: string, teamId: string) => ({
  id,
  title: `Card ${id}`,
  type: 'ACTIVITY',
  teamId,
  tag: null,
});

// Bia logged time in two teams, one of which she is not a member of anymore.
const entries = [
  {
    id: 'e1',
    userId: 'bia',
    startedAt: new Date(`${DATE}T11:00:00.000Z`),
    endedAt: new Date(`${DATE}T12:00:00.000Z`),
    cardId: 'c1',
    taskId: null,
    card: card('c1', 't-b'),
    task: null,
  },
  {
    id: 'e2',
    userId: 'bia',
    startedAt: new Date(`${DATE}T13:00:00.000Z`),
    endedAt: new Date(`${DATE}T13:30:00.000Z`),
    cardId: 'c2',
    taskId: null,
    card: card('c2', 't-a'),
    task: null,
  },
];

function setup() {
  const teamLookups: string[][] = [];
  const service = new TimeEntryService(...[
    {
      findOverlappingDay: async (userId: string, dayStart: Date, dayEnd: Date) =>
        entries.filter(
          (entry) =>
            entry.userId === userId &&
            entry.startedAt < dayEnd &&
            entry.endedAt > dayStart,
        ),
    },
    {},
    {
      findNamesByIds: async (teamIds: string[]) => {
        teamLookups.push(teamIds);
        const names: Record<string, string> = { 't-a': 'Equipe A', 't-b': 'Equipe B' };
        return teamIds.map((id) => ({ id, name: names[id] }));
      },
    },
    {},
    {
      findById: async (id: string) =>
        id === 'bia' ? { id: 'bia', name: 'Bia' } : null,
    },
    { findOverlappingForUsers: async () => [] },
    {},
  ] as unknown as ConstructorParameters<typeof TimeEntryService>);
  return { service, teamLookups };
}

it('shows every entry of the person, whatever the team, named after its team', async () => {
  const { service, teamLookups } = setup();
  const dashboard = await service.getAdminUserDayDashboard('bia', DATE);

  assert.deepEqual(teamLookups, [['t-b', 't-a']]);
  assert.deepEqual(dashboard.teams.map(({ id }) => id), ['t-a', 't-b']);
  assert.deepEqual(dashboard.members, [{ userId: 'bia', userName: 'Bia' }]);
  assert.deepEqual(
    dashboard.blocks.map(({ id, userId, teamName }) => ({ id, userId, teamName })),
    [
      { id: 'e1', userId: 'bia', teamName: 'Equipe B' },
      { id: 'e2', userId: 'bia', teamName: 'Equipe A' },
    ],
  );
  assert.equal(dashboard.stats.loggedSeconds, 90 * 60);
  assert.equal(dashboard.stats.activeMembers, 1);
});

it('answers an empty day without looking up any team', async () => {
  const { service, teamLookups } = setup();
  const dashboard = await service.getAdminUserDayDashboard('bia', '2026-11-01');

  assert.deepEqual(teamLookups, []);
  assert.deepEqual(dashboard.blocks, []);
  assert.deepEqual(dashboard.members, [{ userId: 'bia', userName: 'Bia' }]);
});

it('refuses an unknown person', async () => {
  const { service } = setup();
  await assert.rejects(
    service.getAdminUserDayDashboard('ghost', DATE),
    (error: unknown) => error instanceof AppError && error.statusCode === 404,
  );
});
