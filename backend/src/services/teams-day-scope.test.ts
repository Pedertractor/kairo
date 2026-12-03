import assert from 'node:assert/strict';
import { it } from 'node:test';
import { TimeEntryService } from './time-entry.service.js';
import { AppError } from '../utils/errors.js';

type Member = { role: 'ADMIN' | 'MEMBER'; user: { id: string; name: string } };

const team = (id: string, name: string, admin: string, members: string[]) => ({
  team: {
    id,
    name,
    members: [
      { role: 'ADMIN', user: { id: admin, name: admin } },
      ...members.map((member) => ({ role: 'MEMBER', user: { id: member, name: member } })),
    ] as Member[],
  },
});

// Who admins which team: the supervisor has one team, each leader one more.
const teamsByAdmin: Record<string, ReturnType<typeof team>[]> = {
  supervisor: [team('t-sup', 'Equipe Supervisor', 'supervisor', ['ana'])],
  'leader-a': [team('t-a', 'Equipe A', 'leader-a', ['bia'])],
  'leader-b': [team('t-b', 'Equipe B', 'leader-b', ['caio'])],
  outsider: [team('t-x', 'Equipe X', 'outsider', ['davi'])],
};
const users: Record<string, { id: string; active: boolean; role: string; unit: string; cardNumber: string }> = {
  supervisor: { id: 'supervisor', active: true, role: 'SUPERVISOR', unit: 'TRACTOR', cardNumber: '9000' },
  'leader-a': { id: 'leader-a', active: true, role: 'LEADER', unit: 'TRACTOR', cardNumber: '1000' },
};

function setup() {
  const lookups: string[][] = [];
  const service = new TimeEntryService(...[
    { findOverlappingDayByTeamId: async () => [] },
    {},
    {
      findMembershipsByUserIds: async (userIds: string[]) => {
        lookups.push(userIds);
        return userIds.flatMap((userId) => teamsByAdmin[userId] ?? []);
      },
    },
    {},
    { findById: async (id: string) => users[id] ?? null },
    { findOverlappingForUsers: async () => [] },
    {},
    {
      findLeaderUserIdsOfSupervisor: async (person: { unit: string; card: string }) => {
        assert.deepEqual(person, { unit: 'TRACTOR', card: '9000' });
        return ['leader-a', 'leader-b'];
      },
    },
  ] as unknown as ConstructorParameters<typeof TimeEntryService>);
  return { service, lookups };
}

const scope = (leaderId?: string) => ({ leaderId, includeSupervisedLeaders: true });
const forbidden = (error: unknown) => error instanceof AppError && error.statusCode === 403;

it('shows a supervisor their own teams plus the teams of the leaders below them', async () => {
  const { service, lookups } = setup();
  const dashboard = await service.getAdminTeamsDayDashboard('supervisor', '2026-12-03', undefined, undefined, scope());
  assert.deepEqual(lookups, [['supervisor', 'leader-a', 'leader-b']]);
  assert.deepEqual(dashboard.teams.map(({ id }) => id), ['t-a', 't-b', 't-sup']);
  assert.deepEqual(dashboard.members.map(({ userId }) => userId), ['ana', 'bia', 'caio']);
});

it('narrows a supervisor to one of their leaders, or to their own teams', async () => {
  const { service } = setup();
  const leader = await service.getAdminTeamsDayDashboard('supervisor', '2026-12-03', undefined, undefined, scope('leader-b'));
  assert.deepEqual(leader.teams.map(({ id }) => id), ['t-b']);
  assert.deepEqual(leader.members.map(({ userId }) => userId), ['caio']);

  const own = await service.getAdminTeamsDayDashboard('supervisor', '2026-12-03', undefined, undefined, scope('supervisor'));
  assert.deepEqual(own.teams.map(({ id }) => id), ['t-sup']);
});

it('refuses a leader outside the supervisor hierarchy, and a team outside the picked leader', async () => {
  const { service } = setup();
  await assert.rejects(
    service.getAdminTeamsDayDashboard('supervisor', '2026-12-03', undefined, undefined, scope('outsider')),
    forbidden,
  );
  await assert.rejects(
    service.getAdminTeamsDayDashboard('supervisor', '2026-12-03', 't-a', undefined, scope('leader-b')),
    forbidden,
  );
});

it('keeps a leader to their own teams and refuses any other leaderId', async () => {
  const { service, lookups } = setup();
  const dashboard = await service.getAdminTeamsDayDashboard('leader-a', '2026-12-03', undefined, undefined, scope());
  assert.deepEqual(lookups, [['leader-a']]);
  assert.deepEqual(dashboard.teams.map(({ id }) => id), ['t-a']);
  await assert.rejects(
    service.getAdminTeamsDayDashboard('leader-a', '2026-12-03', undefined, undefined, scope('leader-b')),
    forbidden,
  );
});

it('never expands the hierarchy unless asked, as for the admin panel leader view', async () => {
  const { service, lookups } = setup();
  const dashboard = await service.getAdminTeamsDayDashboard('supervisor', '2026-12-03');
  assert.deepEqual(lookups, [['supervisor']]);
  assert.deepEqual(dashboard.teams.map(({ id }) => id), ['t-sup']);
});
