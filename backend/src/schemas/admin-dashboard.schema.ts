import { z } from 'zod';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida');

export const adminDashboardQuerySchema = z
  .object({
    startDate: dateKeySchema.optional(),
    endDate: dateKeySchema.optional(),
    userId: z.string().min(1).optional(),
  })
  .refine(
    (query) =>
      (query.startDate === undefined && query.endDate === undefined) ||
      (query.startDate !== undefined && query.endDate !== undefined),
    { message: 'Informe startDate e endDate juntos' },
  )
  .refine(
    (query) =>
      !query.startDate ||
      !query.endDate ||
      query.startDate <= query.endDate,
    { message: 'startDate deve ser anterior ou igual a endDate' },
  );

export const adminLeaderParamSchema = z.object({
  leaderId: z.string().min(1),
});

export const adminLeaderDayQuerySchema = z.object({
  date: dateKeySchema.optional(),
  userId: z.string().min(1).optional(),
});

export const adminUserParamSchema = z.object({
  userId: z.string().min(1),
});

export const adminUserDayQuerySchema = z.object({
  date: dateKeySchema.optional(),
});
