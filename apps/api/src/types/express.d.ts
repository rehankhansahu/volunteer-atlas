import type { JwtAccessPayload, TenantContext } from '../domain/types.js';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: JwtAccessPayload;
      tenant?: TenantContext;
    }
  }
}

export {};
