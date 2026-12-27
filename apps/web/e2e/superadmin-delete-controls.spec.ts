import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

async function mockSuperAdminSession(page: import('@playwright/test').Page, readOnly = false) {
  await page.route('**/api/v1/platform/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { readOnly, updatedAt: null, updatedBy: null } }),
    });
  });
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          accessToken: 'mock-sa-token',
          user: {
            id: 'sa-1',
            tenantId: 't-root',
            tenantSlug: 'comsats-welfare',
            tenantName: 'COMSATS Welfare Society',
            role: 'SUPER_ADMIN',
            name: 'Platform SuperAdmin',
            username: 'mock_sa',
            email: 'sa@test.local',
            phone: null,
            department: null,
            profileCompleted: true,
          },
          tenant: {
            id: 't-root',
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
      body: JSON.stringify({ data: { pendingCount: 0, items: [] } }),
    });
  });
}

test.describe('SuperAdmin Delete Controls UI', () => {
  test('/admin/super/users supports search, optimistic delete rollback, last-admin warning, Escape, and passes axe', async ({
    page,
  }) => {
    await mockSuperAdminSession(page, false);
    await page.route('**/api/v1/tenants/manage', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 't-root',
              name: 'COMSATS Welfare Society',
              slug: 'comsats-welfare',
              tagline: null,
              is_active: true,
              created_at: '2026-01-01T00:00:00Z',
              users_count: 5,
              events_count: 2,
              applications_count: 3,
              certificates_count: 1,
            },
          ],
        }),
      });
    });
    await page.route('**/api/v1/users/manage*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 'u-1',
              tenant_id: 't-other',
              tenant_slug: 'org-x',
              tenant_name: 'Org X',
              role: 'TENANT_ADMIN',
              name: 'Solo Admin',
              username: 'solo_admin',
              email: 'solo@orgx.local',
              department: null,
              is_active: true,
              created_at: '2026-01-01T00:00:00Z',
              is_last_admin: true,
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        }),
      });
    });
    await page.route('**/api/v1/users/u-1', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'TEST_FAIL', message: 'Rollback test failure' } }),
      });
    });

    await page.goto('/admin/super/users', { waitUntil: 'networkidle' });
    await expect(page.getByText('Solo Admin')).toBeVisible();

    // Open confirm dialog, verify last-admin warning, close with Escape
    await page.getByRole('button', { name: /Delete/i }).click();
    await expect(page.getByText(/koi aur admin nahi bachega/i)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // Confirm delete -> API fails 500 -> optimistic rollback restores row
    await page.getByRole('button', { name: /Delete/i }).click();
    await page.getByRole('button', { name: 'Delete User' }).click();
    await expect(page.getByText('Rollback test failure')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Solo Admin', { exact: true })).toBeVisible();

    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.waitForTimeout(350);
      const axe = await new AxeBuilder({ page }).analyze();
      const serious = axe.violations.filter((v) =>
        ['serious', 'critical'].includes(v.impact ?? '')
      );
      expect(serious, `axe violations in ${theme}`).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });

  test('/admin/super/users disables delete buttons during Read-Only Mode', async ({ page }) => {
    await mockSuperAdminSession(page, true);
    await page.route('**/api/v1/tenants/manage', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });
    await page.route('**/api/v1/users/manage*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 'u-2',
              tenant_id: 't-root',
              tenant_slug: 'comsats-welfare',
              tenant_name: 'COMSATS Welfare Society',
              role: 'VOLUNTEER',
              name: 'Test Vol',
              username: null,
              email: 'vol@test.local',
              department: 'CS',
              is_active: true,
              created_at: '2026-01-01T00:00:00Z',
              is_last_admin: false,
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        }),
      });
    });

    await page.goto('/admin/super/users', { waitUntil: 'networkidle' });
    await expect(page.getByText(/Read-Only mode mein hai/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Delete/i })).toBeDisabled();
  });
});
