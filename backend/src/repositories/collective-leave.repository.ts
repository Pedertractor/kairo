import type {
  CollectiveLeaveAnswer,
  PrismaClient,
} from '../generated/client.js';

export interface CollectiveLeaveData {
  title: string;
  lastWorkDay: string;
  defaultReturnDay: string;
  fallbackDepartureMinutes: number;
}

export class CollectiveLeaveRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findAll() {
    return this.prisma.collectiveLeave.findMany({
      include: {
        createdBy: { select: { id: true, name: true } },
        _count: { select: { responses: true } },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  findById(id: string) {
    return this.prisma.collectiveLeave.findUnique({ where: { id } });
  }

  findActive() {
    return this.prisma.collectiveLeave.findFirst({
      where: { active: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  create(data: CollectiveLeaveData & { createdById: string }) {
    return this.prisma.collectiveLeave.create({ data });
  }

  update(id: string, data: CollectiveLeaveData) {
    return this.prisma.collectiveLeave.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.prisma.collectiveLeave.delete({ where: { id } });
  }

  /** Only one campaign prompts users at a time. */
  async activate(id: string) {
    await this.prisma.$transaction([
      this.prisma.collectiveLeave.updateMany({
        where: { active: true, id: { not: id } },
        data: { active: false },
      }),
      this.prisma.collectiveLeave.update({
        where: { id },
        data: { active: true },
      }),
    ]);
  }

  deactivate(id: string) {
    return this.prisma.collectiveLeave.update({
      where: { id },
      data: { active: false },
    });
  }

  countResponses(collectiveLeaveId: string) {
    return this.prisma.collectiveLeaveResponse.count({
      where: { collectiveLeaveId },
    });
  }

  findResponse(collectiveLeaveId: string, userId: string) {
    return this.prisma.collectiveLeaveResponse.findUnique({
      where: { collectiveLeaveId_userId: { collectiveLeaveId, userId } },
    });
  }

  findResponses(collectiveLeaveId: string) {
    return this.prisma.collectiveLeaveResponse.findMany({
      where: { collectiveLeaveId },
      include: {
        user: {
          select: { id: true, name: true, employeeId: true, role: true },
        },
        absencePeriod: {
          select: { id: true, startedAt: true, endedAt: true },
        },
      },
    });
  }

  /**
   * Reserves the user's single answer. The unique (campaign, user) index
   * makes a concurrent second answer fail instead of creating a duplicate.
   */
  createResponse(data: {
    collectiveLeaveId: string;
    userId: string;
    answer: CollectiveLeaveAnswer;
    returnDay: string | null;
  }) {
    return this.prisma.collectiveLeaveResponse.create({ data });
  }

  linkAbsence(responseId: string, absencePeriodId: string) {
    return this.prisma.collectiveLeaveResponse.update({
      where: { id: responseId },
      data: { absencePeriodId },
    });
  }

  deleteResponse(responseId: string) {
    return this.prisma.collectiveLeaveResponse.delete({
      where: { id: responseId },
    });
  }

  /** Active users who get the prompt: everyone except production accounts. */
  findEligibleUsers() {
    return this.prisma.user.findMany({
      where: { active: true, production: false },
      select: { id: true, name: true, employeeId: true, role: true },
      orderBy: { name: 'asc' },
    });
  }
}
