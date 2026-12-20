import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('SuperAdmin TXT Export & Archive History UI', () => {
  test('Tenants page shows Export TXT button & section checkboxes, downloads TXT, and passes axe', async ({
    page,
  }) => {
    await page.route('**/api/v1/platform/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { readOnly: false, updatedAt: null, updatedBy: null } }),
      });
    });
    await page.route('**/api/v1/auth/superadmin/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            accessToken: 'mock-sa-token',
            user: {
              id: 'sa-1',
              name: 'Platform SuperAdmin',
              email: 'sa@test.local',
              role: 'SUPER_ADMIN',
              tenantId: 't-1',
              tenantSlug: 'comsats-welfare',
            },
            tenant: {
              id: 't-1',
              slug: 'comsats-welfare',
              name: 'COMSATS Welfare Society',
              status: 'ACTIVE',
            },
          },
        }),
      });
    });
    await page.route('**/api/v1/tenants/manage', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 't-1',
              name: 'COMSATS Welfare Society',
              slug: 'comsats-welfare',
              tagline: 'Campus welfare',
              is_active: true,
              created_at: '2026-01-01T00:00:00Z',
              users_count: 10,
              events_count: 2,
              applications_count: 5,
              certificates_count: 3,
            },
          ],
        }),
      });
    });
    await page.route('**/api/v1/tenants/t-1/export.txt*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        headers: {
          'Content-Disposition': 'attachment; filename="volunteer-atlas-comsats-welfare.txt"',
        },
        body: 'VOLUNTEER ATLAS — ORGANIZATION DATA EXPORT\nEND OF EXPORT\n',
      });
    });

    await page.goto('/superadmin/login', { waitUntil: 'networkidle' });
    await page.getByRole('textbox', { name: /Username/i }).fill('mock_superadmin');
    await page.getByRole('textbox', { name: /^Password/i }).fill('MockPass#1234');
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin\/super\/tenants/);

    await expect(page.getByText('Export sections:')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Audit Logs' })).toHaveCount(0);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export TXT/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.txt');
    await expect(page.getByText(/Export download started/i)).toBeVisible();

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.waitForTimeout(200);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
      ).toEqual([]);
    }
  });

  test('Requests page supports archive-then-purge flow on rejected orgs & Archive History tab', async ({
    page,
  }) => {
    await page.route('**/api/v1/platform/status', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { readOnly: false, updatedAt: null, updatedBy: null } }),
      });
    });
    await page.route('**/api/v1/auth/superadmin/login', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            accessToken: 'mock-sa-token',
            user: {
              id: 'sa-1',
              name: 'Platform SuperAdmin',
              email: 'sa@test.local',
              role: 'SUPER_ADMIN',
              tenantId: 't-1',
              tenantSlug: 'comsats-welfare',
            },
            tenant: {
              id: 't-1',
              slug: 'comsats-welfare',
              name: 'COMSATS Welfare Society',
              status: 'ACTIVE',
            },
          },
        }),
      });
    });
    await page.route('**/api/v1/org-registrations?status=PENDING_REVIEW', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { requests: [], pendingCount: 0 } }),
      });
    });
    await page.route('**/api/v1/org-registrations?status=REJECTED', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            pendingCount: 0,
            requests: [
              {
                id: 'req-rej-1',
                tenant_id: 't-rej-1',
                tenant_slug: 'rejected-demo-org',
                org_name: 'Rejected Demo Org',
                org_type: 'NGO',
                city: 'Lahore',
                country: 'Pakistan',
                official_email: 'rej@example.org',
                phone: '+923001112233',
                website: null,
                description: 'Sample rejected org request for UI verification.',
                planned_event_types: 'Relief',
                first_planned_event: 'Camp',
                expected_volunteers: 15,
                applicant_name: 'Demo Applicant',
                applicant_email: 'app@example.org',
                status: 'REJECTED',
                decision_reason: 'Incomplete details',
                submitted_at: '2026-12-01T00:00:00Z',
                email_verified_at: '2026-12-01T01:00:00Z',
                purge_after: '2026-12-08T00:00:00Z',
              },
            ],
          },
        }),
      });
    });
    await page.route('**/api/v1/tenants/t-rej-1/export.txt*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/plain; charset=utf-8',
        body: 'VOLUNTEER ATLAS — REJECTED ARCHIVE\nEND OF EXPORT\n',
      });
    });
    await page.route('**/api/v1/org-registrations/req-rej-1/purge-rejected', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { purged: true, orgName: 'Rejected Demo Org' } }),
      });
    });
    await page.route('**/api/v1/org-registrations/archive-history', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 'arch-1',
              org_name: 'Rejected Demo Org',
              slug: 'rejected-demo-org',
              status: 'REJECTED',
              purged_at: '2026-12-20T00:00:00Z',
              events_count: 0,
              volunteers_count: 0,
              certificates_count: 0,
            },
          ],
        }),
      });
    });

    await page.goto('/superadmin/login', { waitUntil: 'networkidle' });
    await page.getByRole('textbox', { name: /Username/i }).fill('mock_superadmin');
    await page.getByRole('textbox', { name: /^Password/i }).fill('MockPass#1234');
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin\/super\/tenants/);

    await page.getByRole('link', { name: /Org Requests/i }).click();
    await expect(page).toHaveURL(/\/admin\/super\/requests/);
    await page.getByRole('button', { name: 'Rejected' }).click();

    const purgeBtn = page.getByRole('button', { name: /Purge Rejected Org/i });
    await expect(purgeBtn).toBeDisabled();

    const dlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download Archive/i }).click();
    await dlPromise;

    await expect(purgeBtn).toBeEnabled();
    await purgeBtn.click();
    await expect(page.getByText(/PII-free summary saved in Archive History/i)).toBeVisible();

    await page.getByRole('button', { name: /Archive History/i }).click();
    await expect(page.getByText('rejected-demo-org')).toBeVisible();
  });
});
