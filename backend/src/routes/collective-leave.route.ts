import type { FastifyInstance } from 'fastify';
import { CollectiveLeaveController } from '../controllers/collective-leave.controller.js';
import { createRequireAdmin } from '../middleware/require-admin.js';
import { AbsenceRepository } from '../repositories/absence.repository.js';
import { CardRepository } from '../repositories/card.repository.js';
import { CollectiveLeaveRepository } from '../repositories/collective-leave.repository.js';
import { HierarchyRepository } from '../repositories/hierarchy.repository.js';
import { ShiftRepository } from '../repositories/shift.repository.js';
import { TaskRepository } from '../repositories/task.repository.js';
import { TimeEntryRepository } from '../repositories/time-entry.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import { AbsenceService } from '../services/absence.service.js';
import { CollectiveLeaveService } from '../services/collective-leave.service.js';

export async function collectiveLeaveRoutes(app: FastifyInstance) {
  const userRepository = new UserRepository(app.prisma);
  const absenceRepository = new AbsenceRepository(app.prisma);
  const requireAdmin = createRequireAdmin(userRepository);
  const controller = new CollectiveLeaveController(
    new CollectiveLeaveService(
      new CollectiveLeaveRepository(app.prisma),
      userRepository,
      new ShiftRepository(app.prisma),
      absenceRepository,
      new AbsenceService(
        userRepository,
        absenceRepository,
        new TimeEntryRepository(app.prisma),
        new TaskRepository(app.prisma),
        new CardRepository(app.prisma),
        new HierarchyRepository(app.prisma),
      ),
    ),
  );
  const auth = { preHandler: [app.authenticate] };
  const adminAuth = { preHandler: [app.authenticate, requireAdmin] };

  app.get('/collective-leaves/pending', auth, controller.pending);
  app.post('/collective-leaves/:id/respond', auth, controller.respond);

  app.get('/collective-leaves', adminAuth, controller.list);
  app.post('/collective-leaves', adminAuth, controller.create);
  app.put('/collective-leaves/:id', adminAuth, controller.update);
  app.delete('/collective-leaves/:id', adminAuth, controller.remove);
  app.post('/collective-leaves/:id/activate', adminAuth, controller.activate);
  app.post('/collective-leaves/:id/deactivate', adminAuth, controller.deactivate);
  app.get('/collective-leaves/:id/report', adminAuth, controller.report);
}
