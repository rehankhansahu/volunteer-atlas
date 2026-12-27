import type { Request, Response } from 'express';
import { z } from 'zod';
import { loadEnv } from '../../config/env.js';
import { AppError, badRequest, unauthorized } from '../../utils/errors.js';
import { verifyOAuthState, type OAuthFlowMode } from '../../utils/jwt.js';
import { AuthService } from './auth.service.js';

const REFRESH_COOKIE_NAME = 'va_refresh_token';
const OAUTH_NONCE_COOKIE = 'va_oauth_nonce';

const registerSchema = z.object({
  tenantSlug: z.string().trim().min(1).optional(),
  name: z.string().trim().min(2).max(150),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(5).max(30),
  department: z.string().trim().min(2).max(150),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  tenantSlug: z.string().trim().min(1).optional(),
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().email().optional(),
  username: z.string().trim().min(1).optional(),
  password: z.string().min(1),
  portal: z.enum(['volunteer', 'admin']).optional(),
});

const superAdminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

const oauthExchangeSchema = z.object({
  code: z.string().trim().min(10),
});

const completeProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be 2-100 characters').max(100),
  phone: z
    .string()
    .trim()
    .min(5, 'Valid phone number is required')
    .max(30)
    .regex(/^[+0-9()\-\s]{5,30}$/, 'Valid phone number is required'),
  department: z.string().trim().min(2, 'Department must be 2-100 characters').max(100),
});

function setRefreshCookie(res: Response, rawRefreshToken: string): void {
  const env = loadEnv();
  res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  const env = loadEnv();
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
  });
}

function resolveTenantInput(req: Request, bodyTenantSlug?: string): string {
  const fromHeader = req.header('x-tenant-id')?.trim();
  const fromBody = bodyTenantSlug?.trim();
  if (fromHeader && fromBody && fromHeader !== fromBody) {
    throw badRequest('Conflicting tenant identifier in header and request body');
  }
  const chosen = fromHeader || fromBody;
  if (!chosen) {
    throw badRequest('Organization tenantSlug or x-tenant-id header is required');
  }
  return chosen;
}

export class AuthController {
  constructor(private readonly service = new AuthService()) {}

  register = async (req: Request, res: Response): Promise<void> => {
    const body = registerSchema.parse(req.body);
    const tenantIdentifier = resolveTenantInput(req, body.tenantSlug);
    const result = await this.service.registerVolunteer({
      tenantIdentifier,
      name: body.name,
      email: body.email,
      phone: body.phone,
      department: body.department,
      password: body.password,
    });

    setRefreshCookie(res, result.rawRefreshToken);
    res.status(201).json({
      data: {
        accessToken: result.accessToken,
        user: result.user,
        tenant: result.tenant,
      },
    });
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const body = loginSchema.parse(req.body);
    const identifier = body.identifier ?? body.email ?? body.username;
    if (!identifier) {
      throw badRequest('Email or username is required');
    }

    const tenantIdentifier = resolveTenantInput(req, body.tenantSlug);
    const result = await this.service.login({
      tenantIdentifier,
      identifier,
      password: body.password,
      portal: body.portal,
    });

    setRefreshCookie(res, result.rawRefreshToken);
    res.status(200).json({
      data: {
        accessToken: result.accessToken,
        user: result.user,
        tenant: result.tenant,
      },
    });
  };

  superAdminLogin = async (req: Request, res: Response): Promise<void> => {
    const body = superAdminLoginSchema.parse(req.body);
    const result = await this.service.superAdminLogin({
      username: body.username,
      password: body.password,
      ip: req.ip ?? 'unknown',
    });

    setRefreshCookie(res, result.rawRefreshToken);
    res.status(200).json({
      data: {
        accessToken: result.accessToken,
        user: result.user,
        tenant: result.tenant,
      },
    });
  };

  refresh = async (req: Request, res: Response): Promise<void> => {
    const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    try {
      const result = await this.service.refresh(rawCookie);
      setRefreshCookie(res, result.rawRefreshToken);
      res.status(200).json({
        data: {
          accessToken: result.accessToken,
          user: result.user,
          tenant: result.tenant,
        },
      });
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    await this.service.logout(rawCookie);
    clearRefreshCookie(res);
    res.status(200).json({
      data: { message: 'Logged out successfully' },
    });
  };

  me = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) {
      throw unauthorized();
    }
    const profile = await this.service.getCurrentUser(req.user.sub, req.tenant.id);
    res.status(200).json({ data: profile });
  };

  googleRedirect = async (req: Request, res: Response): Promise<void> => {
    const env = loadEnv();
    const tenantQuery = typeof req.query.tenant === 'string' ? req.query.tenant : undefined;
    const nextQuery = typeof req.query.next === 'string' ? req.query.next : undefined;
    const rawMode = typeof req.query.mode === 'string' ? req.query.mode : 'volunteer';
    const mode: OAuthFlowMode =
      rawMode === 'admin_login' || rawMode === 'admin_register' ? rawMode : 'volunteer';
    const draftId = typeof req.query.draftId === 'string' ? req.query.draftId : undefined;
    const tenantIdentifier =
      mode === 'admin_register' ? undefined : resolveTenantInput(req, tenantQuery);
    const { url, nonce } = await this.service.createGoogleAuthUrl(
      tenantIdentifier,
      nextQuery,
      mode,
      draftId
    );

    res.cookie(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth/oauth/google',
      maxAge: 10 * 60 * 1000,
    });
    res.redirect(302, url);
  };

  googleCallback = async (req: Request, res: Response): Promise<void> => {
    const env = loadEnv();
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const expectedNonce = req.cookies?.[OAUTH_NONCE_COOKIE] as string | undefined;

    res.clearCookie(OAUTH_NONCE_COOKIE, {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1/auth/oauth/google',
    });

    if (oauthError || !code || !state) {
      res.redirect(302, `${env.FRONTEND_URL}/auth/callback?error=oauth_cancelled`);
      return;
    }

    try {
      const result = await this.service.handleGoogleCallback({
        code,
        state,
        expectedNonce,
      });
      if (result.kind === 'org_registered') {
        const params = new URLSearchParams({
          tab: 'register',
          googleRegistered: '1',
          org: result.orgName,
          slug: result.slug,
        });
        res.redirect(302, `${env.FRONTEND_URL}/admin/login?${params.toString()}`);
        return;
      }

      setRefreshCookie(res, result.rawRefreshToken);

      const callbackParams = new URLSearchParams({ code: result.exchangeCode });
      if (result.next) {
        callbackParams.set('next', result.next);
      }
      res.redirect(302, `${env.FRONTEND_URL}/auth/callback?${callbackParams.toString()}`);
    } catch (err) {
      let isOrgRegister = false;
      try {
        isOrgRegister = verifyOAuthState(state).mode === 'admin_register';
      } catch {
        isOrgRegister = false;
      }
      if (isOrgRegister) {
        const msg = err instanceof Error ? err.message : 'Google organization registration failed';
        const params = new URLSearchParams({ tab: 'register', googleError: msg });
        res.redirect(302, `${env.FRONTEND_URL}/admin/login?${params.toString()}`);
        return;
      }
      const errCode =
        err instanceof AppError
          ? ({
              EMAIL_IS_VOLUNTEER: 'email_is_volunteer',
              ADMIN_NOT_REGISTERED: 'admin_not_registered',
              ADMIN_OAUTH_DENIED: 'admin_oauth_denied',
              EMAIL_NOT_VERIFIED: 'email_not_verified',
              TENANT_NOT_APPROVED: 'tenant_not_approved',
              TENANT_INACTIVE: 'tenant_inactive',
              INVALID_OAUTH_STATE: 'session_expired',
              INVALID_OAUTH_NONCE: 'session_expired',
            }[err.code] ?? 'oauth_failed')
          : 'oauth_failed';
      res.redirect(302, `${env.FRONTEND_URL}/auth/callback?error=${errCode}`);
    }
  };

  oauthExchange = async (req: Request, res: Response): Promise<void> => {
    const body = oauthExchangeSchema.parse(req.body);
    const result = await this.service.exchangeOAuthCode(body.code);
    setRefreshCookie(res, result.rawRefreshToken);
    res.status(200).json({
      data: {
        accessToken: result.accessToken,
        user: result.user,
        tenant: result.tenant,
      },
    });
  };

  completeProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const parsed = completeProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid profile data');
    }
    const user = await this.service.completeVolunteerProfile({
      userId: req.user.sub,
      tenantId: req.tenant.id,
      ...parsed.data,
    });
    res.status(200).json({ data: { user } });
  };
}
