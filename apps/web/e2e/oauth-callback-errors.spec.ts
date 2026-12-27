import { expect, test } from '@playwright/test';

const CASES: Array<{ code: string; expected: RegExp }> = [
  { code: 'oauth_cancelled', expected: /cancelled or denied/i },
  { code: 'email_is_volunteer', expected: /volunteer ke taur par registered/i },
  { code: 'admin_not_registered', expected: /admin account nahi mila/i },
  { code: 'admin_oauth_denied', expected: /admin login ki ijazat nahi/i },
  { code: 'email_not_verified', expected: /verified nahi/i },
  { code: 'tenant_not_approved', expected: /review mein hai/i },
  { code: 'tenant_inactive', expected: /inactive ya suspended/i },
  { code: 'session_expired', expected: /session expire/i },
  { code: 'oauth_failed', expected: /mukammal nahi ho saka/i },
];

test.describe('OAuth callback specific error messages', () => {
  for (const c of CASES) {
    test(`renders distinct message for ?error=${c.code}`, async ({ page }) => {
      await page.goto(`/auth/callback?error=${c.code}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('Sign-In Failed')).toBeVisible();
      await expect(page.getByText(c.expected)).toBeVisible();
    });
  }
});
