import type { NextFunction, Request, Response } from 'express';
import type { Role } from '../domain/types.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { asyncHandler } from '../utils/request.js';

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw unauthorized();
    }
    if (!allowedRoles.includes(req.user.role)) {
      throw forbidden(
        `Role ${req.user.role} is not permitted to perform this action`,
        'RBAC_FORBIDDEN'
      );
    }
    next();
  };
}

export interface OwnedTenantResource {
  tenantId: string;
  ownerUserId: string;
}

/**
 * Prevents BOLA/IDOR by enforcing both tenant isolation and object-level ownership
 * for VOLUNTEER users while permitting TENANT_ADMIN/SUPER_ADMIN within the same tenant.
 */
export function requireOwnershipOrAdmin(
  loadResource: (req: Request) => Promise<OwnedTenantResource | null>
) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !req.tenant) {
      throw unauthorized();
    }

    const resource = await loadResource(req);
    if (!resource) {
      throw forbidden('Resource is not accessible', 'BOLA_FORBIDDEN');
    }

    if (resource.tenantId !== req.tenant.id && req.user.role !== 'SUPER_ADMIN') {
      throw forbidden('Cross-tenant resource access denied', 'CROSS_TENANT_ACCESS_DENIED');
    }

    if (req.user.role === 'VOLUNTEER' && resource.ownerUserId !== req.user.sub) {
      throw forbidden('You do not own this resource', 'BOLA_FORBIDDEN');
    }

    next();
  });
}
