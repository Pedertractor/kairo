import { z } from 'zod';

const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data inválida' });

export const collectiveLeaveBodySchema = z.object({
  title: z.string().trim().min(1, 'Título é obrigatório').max(120),
  lastWorkDay: dateKeySchema,
  defaultReturnDay: dateKeySchema,
  fallbackDepartureTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, { message: 'Horário inválido' }),
});

export const collectiveLeaveIdParamSchema = z.object({
  id: z.string().min(1),
});

export const collectiveLeaveRespondSchema = z.object({
  confirm: z.boolean(),
  returnDay: dateKeySchema.optional(),
});
