import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  collectiveLeaveBodySchema,
  collectiveLeaveIdParamSchema,
  collectiveLeaveRespondSchema,
} from '../schemas/collective-leave.schema.js';
import { CollectiveLeaveService } from '../services/collective-leave.service.js';
import { AppError, handleControllerError } from '../utils/errors.js';
import { MENSAGENS, sendSuccess } from '../utils/response.js';

function parseId(request: FastifyRequest): string {
  const params = collectiveLeaveIdParamSchema.safeParse(request.params);

  if (!params.success) {
    throw new AppError(400, MENSAGENS.REQUISICAO_INVALIDA);
  }

  return params.data.id;
}

function parseBody(request: FastifyRequest) {
  const body = collectiveLeaveBodySchema.safeParse(request.body);

  if (!body.success) {
    throw new AppError(
      400,
      body.error.issues[0]?.message ?? MENSAGENS.REQUISICAO_INVALIDA,
    );
  }

  return body.data;
}

export class CollectiveLeaveController {
  constructor(private readonly service: CollectiveLeaveService) {}

  pending = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = await this.service.getPendingForUser(request.user.sub);
      return sendSuccess(reply, { collectiveLeave: result });
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  respond = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const id = parseId(request);
      const body = collectiveLeaveRespondSchema.safeParse(request.body);

      if (!body.success) {
        throw new AppError(400, MENSAGENS.REQUISICAO_INVALIDA);
      }

      const result = await this.service.respond(request.user.sub, id, body.data);

      return sendSuccess(
        reply,
        result,
        200,
        body.data.confirm
          ? MENSAGENS.FERIAS_COLETIVAS_CONFIRMADA_SUCESSO
          : MENSAGENS.FERIAS_COLETIVAS_RECUSADA_SUCESSO,
      );
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  list = async (_request: FastifyRequest, reply: FastifyReply) => {
    try {
      return sendSuccess(reply, { collectiveLeaves: await this.service.list() });
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  create = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const collectiveLeaves = await this.service.create(
        request.user.sub,
        parseBody(request),
      );
      return sendSuccess(
        reply,
        { collectiveLeaves },
        201,
        MENSAGENS.FERIAS_COLETIVAS_CRIADA_SUCESSO,
      );
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  update = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const collectiveLeaves = await this.service.update(
        parseId(request),
        parseBody(request),
      );
      return sendSuccess(
        reply,
        { collectiveLeaves },
        200,
        MENSAGENS.FERIAS_COLETIVAS_ATUALIZADA_SUCESSO,
      );
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  remove = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const collectiveLeaves = await this.service.remove(parseId(request));
      return sendSuccess(
        reply,
        { collectiveLeaves },
        200,
        MENSAGENS.FERIAS_COLETIVAS_EXCLUIDA_SUCESSO,
      );
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  activate = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const collectiveLeaves = await this.service.activate(parseId(request));
      return sendSuccess(
        reply,
        { collectiveLeaves },
        200,
        MENSAGENS.FERIAS_COLETIVAS_ATIVADA_SUCESSO,
      );
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  deactivate = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const collectiveLeaves = await this.service.deactivate(parseId(request));
      return sendSuccess(
        reply,
        { collectiveLeaves },
        200,
        MENSAGENS.FERIAS_COLETIVAS_DESATIVADA_SUCESSO,
      );
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };

  report = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      return sendSuccess(reply, await this.service.report(parseId(request)));
    } catch (error) {
      return handleControllerError(error, reply);
    }
  };
}
