import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Org Self-Registration & Past-Volunteer Invitation UI', () => {
  test('Public /admin/register loads in Light/Dark, fits desktop viewport, and passes axe', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/admin/register');

    await expect(page.getByRole('heading', { name: /Register Your Organization/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Submit Organization Request/i })).toBeVisible();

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

  test('SuperAdmin requests page & Admin event create invite preview work cleanly', async ({
    page,
  }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByPlaceholder('admin_cui').fill('superadmin_cui');
    await page.getByPlaceholder('Your password').fill('AtlasSuper#2026');
    await page.getByRole('button', { name: 'Login as Admin' }).click();

    await expect(page).toHaveURL(/\/admin\/dashboard/);
    await page.getByRole('link', { name: /Org Requests/i }).click();
    await expect(page).toHaveURL(/\/admin\/super\/requests/);
    await expect(page.getByText('Organization Registration Requests')).toBeVisible();

    await page.goto('/admin/events/create');
    await expect(page.getByText('Invite past volunteers')).toBeVisible();
    await expect(page.getByText(/purane volunteers ko invitation jaye gi/i)).toBeVisible();
  });
});
