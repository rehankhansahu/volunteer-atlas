import { describe, expect, it } from 'vitest';
import { buildEmailContent } from '../kafka/mailer.js';

describe('Organization email templates include admin login link from FRONTEND_URL', () => {
  const frontendUrl = 'https://volunteer-atlas-web.vercel.app';
  const expectedLoginUrl = `${frontendUrl}/admin/login`;

  it('includes admin login link in ORG_VERIFY_EMAIL', () => {
    const email = buildEmailContent({
      type: 'ORG_VERIFY_EMAIL',
      tenantId: 't-1',
      tenantName: 'Demo Org',
      recipientEmail: 'admin@demo.org',
      recipientName: 'Demo Admin',
      verifyUrl: `${frontendUrl}/admin/verify-email?token=abc123`,
      loginUrl: expectedLoginUrl,
      timestamp: new Date().toISOString(),
    });
    expect(email.html).toContain(expectedLoginUrl);
    expect(email.text).toContain(expectedLoginUrl);
    expect(email.html).toContain('Sign in as organization admin');
  });

  it('includes admin login link in ORG_APPROVED', () => {
    const email = buildEmailContent({
      type: 'ORG_APPROVED',
      tenantId: 't-1',
      tenantName: 'Demo Org',
      recipientEmail: 'admin@demo.org',
      recipientName: 'Demo Admin',
      loginUrl: expectedLoginUrl,
      timestamp: new Date().toISOString(),
    });
    expect(email.html).toContain(expectedLoginUrl);
    expect(email.text).toContain(expectedLoginUrl);
    expect(email.html).toContain('Sign in as organization admin');
  });

  it('includes admin login link in ORG_REJECTED', () => {
    const email = buildEmailContent({
      type: 'ORG_REJECTED',
      tenantId: 't-1',
      tenantName: 'Demo Org',
      recipientEmail: 'admin@demo.org',
      recipientName: 'Demo Admin',
      reason: 'Incomplete organization details',
      loginUrl: expectedLoginUrl,
      timestamp: new Date().toISOString(),
    });
    expect(email.html).toContain(expectedLoginUrl);
    expect(email.text).toContain(expectedLoginUrl);
    expect(email.html).toContain('Sign in as organization admin');
  });
});
