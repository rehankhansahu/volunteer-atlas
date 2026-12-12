import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Request } from 'express';
import { pinoHttp } from 'pino-http';
import { logger } from '../utils/logger.js';

export const httpLogger = pinoHttp({
  logger,
  genReqId: (req: IncomingMessage) => (req as Request).requestId ?? '',
  customProps: (req: IncomingMessage) => {
    const expressReq = req as Request;
    return {
      requestId: expressReq.requestId ?? null,
      tenantId: expressReq.tenant?.id ?? expressReq.user?.tenantId ?? null,
      userId: expressReq.user?.sub ?? null,
      role: expressReq.user?.role ?? null,
    };
  },
  customLogLevel: (_req: IncomingMessage, res: ServerResponse, err?: Error) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
});
