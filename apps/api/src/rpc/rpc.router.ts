import { Router, type Request, type Response } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/rbac.middleware.js';
import { resolveTenant } from '../middleware/tenant.middleware.js';
import { unauthorized } from '../utils/errors.js';
import { asyncHandler } from '../utils/request.js';
import { executeRpcCall } from './rpc.handlers.js';
import { RPC_ERROR, type JsonRpcResponse } from './rpc.types.js';

export function createRpcRouter(): Router {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) {
        throw unauthorized();
      }

      const ctx = { user: req.user, tenant: req.tenant };

      if (Array.isArray(req.body)) {
        if (req.body.length === 0) {
          res.status(400).json({
            jsonrpc: '2.0',
            id: null,
            error: {
              code: RPC_ERROR.INVALID_REQUEST,
              message: 'Empty JSON-RPC batch request is invalid',
            },
          });
          return;
        }
        const responses = (
          await Promise.all(req.body.map((item) => executeRpcCall(item, ctx)))
        ).filter((item): item is JsonRpcResponse => item !== null);
        if (responses.length === 0) {
          res.status(204).end();
          return;
        }
        res.status(200).json(responses);
        return;
      }

      const response = await executeRpcCall(req.body, ctx);
      if (response === null) {
        res.status(204).end();
        return;
      }
      res.status(200).json(response);
    })
  );

  return router;
}
