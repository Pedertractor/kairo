import type { FastifyInstance } from 'fastify';
import { InfractionController } from '../controllers/infraction.controller.js';
import { UserRole } from '../generated/client.js';
import { createRequireAdminOrLeader } from '../middleware/require-admin-or-leader.js';
import { createRequireRoles } from '../middleware/require-roles.js';
import { HierarchyRepository } from '../repositories/hierarchy.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import { InfractionService } from '../services/infraction.service.js';
import { InfractionLeaderRepository } from '../repositories/infraction-leader.repository.js';

export async function infractionRoutes(app: FastifyInstance) {
  const users = new UserRepository(app.prisma);
  const requireAdminOrSupervisor = createRequireRoles(users, [UserRole.ADMIN, UserRole.SUPERVISOR]);
  const requireAdminOrLeader = createRequireAdminOrLeader(users);
  const controller = new InfractionController(
    new InfractionService(),
    new InfractionLeaderRepository(app.prisma),
    users,
    new HierarchyRepository(app.prisma),
  );

  app.get('/infractions/leaders', {
    preHandler: [app.authenticate, requireAdminOrSupervisor],
  }, controller.listLeaders);

  app.get('/infractions', {
    preHandler: [app.authenticate, requireAdminOrLeader],
  }, controller.getReport);
}
