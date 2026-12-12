import { expect, test } from '@playwright/test';

test.describe('Volunteer Atlas E2E Flows', () => {
  test('Flow 1: Public landing -> Volunteer login -> Events searchParams -> Certificates', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Volunteer Atlas').first()).toBeVisible();
    await expect(
      page.getByText('A Smart Multi-Tenant Volunteer Management Platform')
    ).toBeVisible();

    await page.goto('/volunteer/login');
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page
      .getByPlaceholder('ayesha.khan@comsats-welfare.org')
      .fill('ayesha.khan@comsats-welfare.org');
    await page.getByPlaceholder('Your password').fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/volunteer\/dashboard/);
    await expect(page.getByText('Welcome, Ayesha Khan!')).toBeVisible();

    await page.getByRole('link', { name: 'Available Events' }).first().click();
    await expect(page).toHaveURL(/\/volunteer\/events/);
    await expect(page.getByText('COMSATS Tech & Career Expo 2026')).toBeVisible();

    await page.getByPlaceholder('Search events or venue...').fill('Winter');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(/search=Winter/);
    await expect(page.getByText('Winter Warmth & Blood Donation Drive')).toBeVisible();

    await page.getByRole('link', { name: 'My Certificates' }).click();
    await expect(page).toHaveURL(/\/volunteer\/certificates/);
    await expect(page.getByText('VA-COM-000001')).toBeVisible();
  });

  test('Flow 2: Admin login -> Dashboard -> Events -> Applications & RBAC verification', async ({
    page,
  }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByPlaceholder('admin_cui').fill('admin_cui');
    await page.getByPlaceholder('Your password').fill('AtlasAdmin#2026');
    await page.getByRole('button', { name: 'Login as Admin' }).click();

    await expect(page).toHaveURL(/\/admin\/dashboard/);
    await expect(page.getByText('Dashboard Overview')).toBeVisible();
    await expect(page.getByText('Total Volunteers')).toBeVisible();

    await page.getByRole('link', { name: 'Manage Events' }).click();
    await expect(page).toHaveURL(/\/admin\/events/);
    await expect(page.getByText('COMSATS Tech & Career Expo 2026')).toBeVisible();

    await page.getByRole('link', { name: 'Applications' }).click();
    await expect(page).toHaveURL(/\/admin\/applications/);
    await expect(page.getByText('All Event Applications')).toBeVisible();

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');
  });
});
