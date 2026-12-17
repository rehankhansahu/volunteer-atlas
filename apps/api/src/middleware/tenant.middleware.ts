import type { NextFunction, Request, Response } from 'express';
import { query } from '../config/database.js';
import type { TenantRecord } from '../domain/types.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { asyncHandler } from '../utils/request.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function findActiveTenantByIdentifier(
  identifier: string
): Promise<TenantRecord | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  const isUuid = UUID_REGEX.test(trimmed);
  const res = await query<TenantRecord>(
    isUuid
      ? "SELECT * FROM tenants WHERE id = $1 AND is_active = TRUE AND status = 'ACTIVE' LIMIT 1"
      : "SELECT * FROM tenants WHERE slug = $1 AND is_active = TRUE AND status = 'ACTIVE' LIMIT 1",
    [trimmed]
  );
  return res.rows[0] ?? null;
}

async function findTenantByIdAnyStatus(id: string): Promise<TenantRecord | null> {
  const res = await query<TenantRecord>('SELECT * FROM tenants WHERE id = $1 LIMIT 1', [id]);
  return res.rows[0] ?? null;
}

/**
 * Resolves tenant context strictly from JWT claim (primary) and verifies x-tenant-id header fallback.
 * Any cross-tenant mismatch for non-platform operations returns 403 immediately.
 */
export function resolveTenant(
  options: {
    required?: boolean;
    allowSuperAdminHeaderOverride?: boolean;
    allowIncompleteProfile?: boolean;
  } = {}
) {
  const {
    required = true,
    allowSuperAdminHeaderOverride = false,
    allowIncompleteProfile = false,
  } = options;

  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const headerTenant = req.header('x-tenant-id')?.trim();

    if (req.user) {
      if (headerTenant) {
        const headerResolved = await findActiveTenantByIdentifier(headerTenant);
        if (!headerResolved) {
          throw notFound('Specified tenant in x-tenant-id header was not found');
        }
        const isMismatch = headerResolved.id !== req.user.tenantId;
        if (isMismatch) {
          if (allowSuperAdminHeaderOverride && req.user.role === 'SUPER_ADMIN') {
            req.tenant = {
              id: headerResolved.id,
              slug: headerResolved.slug,
              name: headerResolved.name,
            };
            next();
            return;
          }
          throw forbidden(
            'Cross-tenant access denied: token tenant does not match x-tenant-id header',
            'CROSS_TENANT_ACCESS_DENIED'
          );
        }
      }

      const jwtTenant = await findTenantByIdAnyStatus(req.user.tenantId);
      if (!jwtTenant) {
        throw forbidden('Tenant is inactive or does not exist', 'TENANT_INACTIVE');
      }
      if (!jwtTenant.is_active || (jwtTenant.status && jwtTenant.status !== 'ACTIVE')) {
        throw forbidden(
          'Your organization registration is not approved yet or was rejected',
          'TENANT_NOT_APPROVED'
        );
      }
      if (!allowIncompleteProfile && req.user.role === 'VOLUNTEER') {
        const profRes = await query<{ profile_completed: boolean }>(
          'SELECT profile_completed FROM users WHERE id = $1 AND tenant_id = $2 LIMIT 1',
          [req.user.sub, jwtTenant.id]
        );
        if (profRes.rows[0] && profRes.rows[0].profile_completed === false) {
          throw forbidden(
            'Please complete your volunteer profile before accessing this resource',
            'PROFILE_INCOMPLETE'
          );
        }
      }
      req.tenant = {
        id: jwtTenant.id,
        slug: jwtTenant.slug,
        name: jwtTenant.name,
      };
      next();
      return;
    }

    if (headerTenant) {
      const resolved = await findActiveTenantByIdentifier(headerTenant);
      if (!resolved) {
        throw notFound('Specified tenant was not found');
      }
      req.tenant = {
        id: resolved.id,
        slug: resolved.slug,
        name: resolved.name,
      };
      next();
      return;
    }

    if (required) {
      throw badRequest('Tenant context is required via JWT claim or x-tenant-id header');
    }

    next();
  });
}
