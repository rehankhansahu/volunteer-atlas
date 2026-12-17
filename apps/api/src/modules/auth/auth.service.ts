import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { loadEnv } from '../../config/env.js';
import {
  toSafeUser,
  type SafeUser,
  type TenantRecord,
  type UserRecord,
} from '../../domain/types.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../utils/errors.js';
import { publishAuditEvent, publishEmailEvent } from '../../kafka/kafka.producer.js';
import {
  generateRawRefreshToken,
  hashToken,
  signAccessToken,
  signOAuthState,
  verifyOAuthState,
} from '../../utils/jwt.js';
import { TenantsRepository } from '../tenants/tenants.repository.js';
import { OrgRegistrationsService } from '../org-registrations/org-registrations.service.js';
import { AuthRepository } from './auth.repository.js';

const BCRYPT_ROUNDS = 12;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface AuthResult {
  accessToken: string;
  rawRefreshToken: string;
  user: SafeUser;
  tenant: { id: string; slug: string; name: string; status?: string };
}

interface PendingOAuthExchange {
  userId: string;
  tenantId: string;
  expiresAt: number;
}

const pendingOAuthExchanges = new Map<string, PendingOAuthExchange>();

export class AuthService {
  constructor(
    private readonly authRepo = new AuthRepository(),
    private readonly tenantsRepo = new TenantsRepository()
  ) {}

  private async resolveTenantForLogin(
    identifier: string,
    loginIdentifier: string
  ): Promise<TenantRecord> {
    const trimmed = identifier.trim();
    if (trimmed === '__pending__') {
      const res = await this.tenantsRepo.findPendingOrRejectedByApplicantEmail(loginIdentifier);
      if (!res) {
        throw notFound('No pending or rejected organization found for this email');
      }
      return res;
    }

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(trimmed);
    const tenant = isUuid
      ? await this.tenantsRepo.findById(trimmed)
      : await this.tenantsRepo.findBySlug(trimmed);

    if (!tenant) {
      throw notFound('Specified organization tenant was not found');
    }
    return tenant;
  }

  private async issueTokens(user: UserRecord, tenant: TenantRecord): Promise<AuthResult> {
    const accessToken = signAccessToken({
      sub: user.id,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      role: user.role,
      email: user.email,
      name: user.name,
    });

    const rawRefreshToken = generateRawRefreshToken();
    await this.authRepo.createRefreshToken({
      tenantId: tenant.id,
      userId: user.id,
      tokenHash: hashToken(rawRefreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    });

    return {
      accessToken,
      rawRefreshToken,
      user: toSafeUser(user, { slug: tenant.slug, name: tenant.name }),
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        status: tenant.status ?? (tenant.is_active ? 'ACTIVE' : 'SUSPENDED'),
      },
    };
  }

  private async resolveActiveTenant(identifier: string): Promise<TenantRecord> {
    const tenant = await this.resolveTenantForLogin(identifier, '');
    if (!tenant.is_active || (tenant.status && tenant.status !== 'ACTIVE')) {
      throw notFound('Specified organization tenant was not found');
    }
    return tenant;
  }

  async registerVolunteer(input: {
    tenantIdentifier: string;
    name: string;
    email: string;
    phone: string;
    department: string;
    password: string;
  }): Promise<AuthResult> {
    const tenant = await this.resolveActiveTenant(input.tenantIdentifier);
    const existing = await this.authRepo.findUserByIdentifierInTenant(input.email, tenant.id);
    if (existing) {
      throw conflict('An account with this email already exists in this organization');
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await this.authRepo.createVolunteerUser({
      tenantId: tenant.id,
      name: input.name,
      email: input.email,
      phone: input.phone,
      department: input.department,
      passwordHash,
      role: 'VOLUNTEER',
    });

    const nowIso = new Date().toISOString();
    void publishEmailEvent({
      type: 'WELCOME_VOLUNTEER',
      tenantId: tenant.id,
      tenantName: tenant.name,
      recipientEmail: user.email,
      recipientName: user.name,
      timestamp: nowIso,
    });
    void publishAuditEvent({
      tenantId: tenant.id,
      actorUserId: user.id,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: user.id,
      metadata: { role: user.role },
      timestamp: nowIso,
    });

    return this.issueTokens(user, tenant);
  }

  async login(input: {
    tenantIdentifier: string;
    identifier: string;
    password: string;
  }): Promise<AuthResult> {
    if (process.env.NODE_ENV !== 'test') {
      void new OrgRegistrationsService().purgeExpiredRejectedRegistrations();
    }
    const tenant = await this.resolveTenantForLogin(input.tenantIdentifier, input.identifier);
    const tenantStatus = tenant.status ?? (tenant.is_active ? 'ACTIVE' : 'SUSPENDED');
    const allowPendingAdmin =
      tenantStatus === 'PENDING_EMAIL_VERIFICATION' ||
      tenantStatus === 'PENDING_REVIEW' ||
      tenantStatus === 'REJECTED';
    const user = await this.authRepo.findUserByIdentifierInTenant(
      input.identifier,
      tenant.id,
      allowPendingAdmin
    );
    if (!user || !user.password_hash) {
      throw unauthorized('Invalid credentials');
    }

    const matches = await bcrypt.compare(input.password, user.password_hash);
    if (!matches) {
      throw unauthorized('Invalid credentials');
    }

    if (tenantStatus === 'PENDING_EMAIL_VERIFICATION') {
      throw forbidden(
        'Please verify your organization email address before signing in.',
        'EMAIL_NOT_VERIFIED'
      );
    }
    if (tenantStatus !== 'ACTIVE') {
      if (
        user.role !== 'TENANT_ADMIN' ||
        (tenantStatus !== 'PENDING_REVIEW' && tenantStatus !== 'REJECTED')
      ) {
        throw forbidden('Organization is not approved or is inactive', 'TENANT_NOT_APPROVED');
      }
    }

    return this.issueTokens(user, tenant);
  }

  async refresh(rawRefreshToken: string | undefined): Promise<AuthResult> {
    if (!rawRefreshToken) {
      throw unauthorized('Refresh token missing', 'REFRESH_TOKEN_MISSING');
    }

    const oldHash = hashToken(rawRefreshToken);
    const newRawToken = generateRawRefreshToken();
    const newHash = hashToken(newRawToken);
    const result = await this.authRepo.rotateRefreshToken(
      oldHash,
      newHash,
      new Date(Date.now() + REFRESH_TTL_MS)
    );

    if (result.status === 'reused') {
      throw unauthorized(
        'Refresh token reuse detected; session family revoked',
        'REFRESH_TOKEN_REUSED'
      );
    }
    if (result.status !== 'rotated') {
      throw unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const tenant = await this.tenantsRepo.findById(result.tenantId);
    if (!tenant) {
      throw forbidden('Organization is inactive', 'TENANT_INACTIVE');
    }

    const tenantStatus = tenant.status ?? (tenant.is_active ? 'ACTIVE' : 'SUSPENDED');
    const allowPendingAdmin = tenantStatus === 'PENDING_REVIEW' || tenantStatus === 'REJECTED';
    const user = await this.authRepo.findUserByIdInTenant(
      result.userId,
      tenant.id,
      allowPendingAdmin
    );
    if (!user) {
      throw unauthorized('User account not found');
    }

    if (tenantStatus !== 'ACTIVE') {
      if (
        user.role !== 'TENANT_ADMIN' ||
        (tenantStatus !== 'PENDING_REVIEW' && tenantStatus !== 'REJECTED')
      ) {
        throw forbidden('Organization is inactive', 'TENANT_INACTIVE');
      }
    }

    const accessToken = signAccessToken({
      sub: user.id,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
      role: user.role,
      email: user.email,
      name: user.name,
    });

    return {
      accessToken,
      rawRefreshToken: newRawToken,
      user: toSafeUser(user, { slug: tenant.slug, name: tenant.name }),
      tenant: {
        id: tenant.id,
        slug: tenant.slug,
        name: tenant.name,
        status: tenantStatus,
      },
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    await this.authRepo.revokeRefreshTokenFamilyByHash(hashToken(rawRefreshToken));
  }

  async getCurrentUser(
    userId: string,
    tenantId: string
  ): Promise<{
    user: SafeUser;
    tenant: { id: string; slug: string; name: string };
  }> {
    const tenant = await this.tenantsRepo.findById(tenantId);
    if (!tenant || !tenant.is_active) {
      throw forbidden('Organization is inactive', 'TENANT_INACTIVE');
    }
    const user = await this.authRepo.findUserByIdInTenant(userId, tenant.id);
    if (!user) {
      throw unauthorized('User session no longer valid');
    }
    return {
      user: toSafeUser(user, { slug: tenant.slug, name: tenant.name }),
      tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name },
    };
  }

  async createGoogleAuthUrl(
    tenantIdentifier: string,
    nextPath?: string
  ): Promise<{ url: string; nonce: string }> {
    const env = loadEnv();
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CALLBACK_URL) {
      throw badRequest('Google OAuth 2.0 is not configured on this server');
    }

    const tenant = await this.resolveActiveTenant(tenantIdentifier);
    const nonce = crypto.randomBytes(16).toString('hex');
    const state = signOAuthState({ tenantSlug: tenant.slug, nonce, next: nextPath });

    const params = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_CALLBACK_URL,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'offline',
      prompt: 'select_account',
    });

    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      nonce,
    };
  }

  async handleGoogleCallback(input: {
    code: string;
    state: string;
    expectedNonce?: string;
  }): Promise<AuthResult & { exchangeCode: string; next?: string }> {
    const env = loadEnv();
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_CALLBACK_URL) {
      throw badRequest('Google OAuth 2.0 is not configured on this server');
    }

    const parsedState = verifyOAuthState(input.state);
    if (!input.expectedNonce || parsedState.nonce !== input.expectedNonce) {
      throw unauthorized('OAuth state CSRF validation failed', 'INVALID_OAUTH_STATE');
    }

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: input.code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_CALLBACK_URL,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenResponse.ok) {
      throw unauthorized('Failed to exchange Google OAuth authorization code', 'OAUTH_FAILED');
    }

    const tokenJson = (await tokenResponse.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      throw unauthorized('Google OAuth did not return an access token', 'OAUTH_FAILED');
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    });
    if (!userInfoRes.ok) {
      throw unauthorized('Failed to retrieve Google user profile', 'OAUTH_FAILED');
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };
    if (!profile.sub || !profile.email) {
      throw unauthorized('Google profile missing required email or subject', 'OAUTH_FAILED');
    }

    const tenant = await this.resolveActiveTenant(parsedState.tenantSlug);
    const user = await this.findOrCreateGoogleVolunteer({
      tenantId: tenant.id,
      sub: profile.sub,
      email: profile.email,
      emailVerified: profile.email_verified === true,
      name: profile.name ?? null,
    });

    const tokens = await this.issueTokens(user, tenant);
    const exchangeCode = crypto.randomBytes(24).toString('hex');
    pendingOAuthExchanges.set(exchangeCode, {
      userId: user.id,
      tenantId: tenant.id,
      expiresAt: Date.now() + 2 * 60 * 1000,
    });

    return { ...tokens, exchangeCode, next: parsedState.next };
  }

  async findOrCreateGoogleVolunteer(input: {
    tenantId: string;
    sub: string;
    email: string;
    emailVerified: boolean;
    name: string | null;
  }): Promise<UserRecord> {
    if (!input.emailVerified) {
      throw unauthorized('Google account email must be verified', 'EMAIL_NOT_VERIFIED');
    }

    const linked = await this.authRepo.findOAuthAccount(input.tenantId, 'google', input.sub);
    if (linked) {
      const existingBySub = await this.authRepo.findUserByIdInTenant(
        linked.user_id,
        input.tenantId
      );
      if (existingBySub) return existingBySub;
    }

    let user = await this.authRepo.findUserByIdentifierInTenant(input.email, input.tenantId);
    if (!user) {
      user = await this.authRepo.createVolunteerUser({
        tenantId: input.tenantId,
        name: input.name?.trim() || input.email.split('@')[0],
        email: input.email,
        phone: null,
        department: null,
        passwordHash: null,
        role: 'VOLUNTEER',
        profileCompleted: false,
      });
    }

    await this.authRepo.linkOAuthAccount({
      tenantId: input.tenantId,
      userId: user.id,
      provider: 'google',
      providerUserId: input.sub,
    });

    return user;
  }

  async completeVolunteerProfile(input: {
    userId: string;
    tenantId: string;
    fullName: string;
    phone: string;
    department: string;
  }): Promise<SafeUser> {
    const tenant = await this.tenantsRepo.findById(input.tenantId);
    if (!tenant || !tenant.is_active) {
      throw forbidden('Organization is inactive', 'TENANT_INACTIVE');
    }

    const updated = await this.authRepo.completeVolunteerProfile(input);
    if (!updated) {
      throw notFound('Volunteer account not found');
    }

    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.userId,
      action: 'PROFILE_COMPLETED',
      entityType: 'user',
      entityId: input.userId,
      metadata: { department: input.department.trim() },
      timestamp: new Date().toISOString(),
    });

    return toSafeUser(updated, { slug: tenant.slug, name: tenant.name });
  }

  async exchangeOAuthCode(code: string): Promise<AuthResult> {
    const entry = pendingOAuthExchanges.get(code);
    pendingOAuthExchanges.delete(code);

    if (!entry || entry.expiresAt < Date.now()) {
      throw unauthorized('Invalid or expired OAuth exchange code', 'INVALID_OAUTH_CODE');
    }

    const tenant = await this.tenantsRepo.findById(entry.tenantId);
    if (!tenant || !tenant.is_active) {
      throw forbidden('Organization is inactive', 'TENANT_INACTIVE');
    }

    const user = await this.authRepo.findUserByIdInTenant(entry.userId, tenant.id);
    if (!user) {
      throw unauthorized('User account not found');
    }

    return this.issueTokens(user, tenant);
  }
}
