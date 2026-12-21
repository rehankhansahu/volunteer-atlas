import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Org Self-Registration & Past-Volunteer Invitation UI', () => {
  test('Public /admin/register redirects to /admin/login?tab=register, fits desktop viewport, and passes axe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/admin/register');

    await expect(page).toHaveURL(/\/admin\/login\?tab=register/);
    await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
    await expect(page.getByText('Step 1 of 2: Organization details')).toBeVisible();
    await expect(page.getByRole('button', { name: /Next: Admin account/i })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // Light mode axe
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light';
    });
    await page.waitForTimeout(300);
    let axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      []
    );

    // Dark mode axe
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await page.waitForTimeout(300);
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      []
    );
  });

  test('Admin event create invite preview works cleanly', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByPlaceholder('admin_cui').fill('admin_cui');
    await page.getByPlaceholder('Your password').fill('AtlasAdmin#2026');
    await page.locator('form button[type="submit"]').click();

    await expect(page).toHaveURL(/\/admin\/dashboard/);
    await page.goto('/admin/events/create');
    await expect(page.getByText('Invite past volunteers')).toBeVisible();
    await expect(page.getByText(/purane volunteers ko invitation jaye gi/i)).toBeVisible();
  });
});
