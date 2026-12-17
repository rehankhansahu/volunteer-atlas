import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Volunteer Google Signup & Profile Completion', () => {
  test('/volunteer/register has Continue with Google button and validates org selection', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/volunteer/register');

    const googleBtn = page.getByRole('button', { name: /Continue with Google/i });
    await expect(googleBtn).toBeVisible();

    // Selecting empty org shows inline error on click
    await page.getByLabel('Organization').evaluate((el: HTMLSelectElement) => {
      const opt = document.createElement('option');
      opt.value = '';
      opt.text = 'Select';
      el.appendChild(opt);
      el.value = '';
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await googleBtn.click();
    await expect(page.getByText(/Please select an organization/i)).toBeVisible();

    // Selecting comsats-welfare navigates to OAuth URL with tenant=comsats-welfare
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/v1/auth/oauth/google')),
      googleBtn.click(),
    ]);
    expect(req.url()).toContain('tenant=comsats-welfare');
  });

  test('/volunteer/complete-profile loads in Light/Dark, fits desktop, validates, and redirects on submit', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            accessToken: 'mock-access-token',
            user: {
              id: 'u-google-1',
              tenantId: 't-1',
              role: 'VOLUNTEER',
              name: 'Google Test User',
              username: null,
              email: 'googletest@example.com',
              phone: null,
              department: null,
              profileCompleted: false,
            },
            tenant: { id: 't-1', slug: 'comsats-welfare', name: 'COMSATS Welfare Society' },
          },
        }),
      });
    });

    await page.route('**/api/v1/auth/complete-profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            user: {
              id: 'u-google-1',
              tenantId: 't-1',
              role: 'VOLUNTEER',
              name: 'Google Test User',
              username: null,
              email: 'googletest@example.com',
              phone: '+92 300 1234567',
              department: 'Computer Science',
              profileCompleted: true,
            },
          },
        }),
      });
    });

    await page.goto('/volunteer/complete-profile');
    await expect(page.getByRole('heading', { name: /Complete your profile/i })).toBeVisible();
    await expect(page.locator('#cp-email')).toHaveValue('googletest@example.com');
    await expect(page.locator('#cp-email')).toHaveAttribute('readonly', '');
    await expect(page.getByLabel(/Full Name/i)).toHaveValue('Google Test User');

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // Light & Dark axe checks
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light';
    });
    await page.waitForTimeout(300);
    let axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      []
    );

    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await page.waitForTimeout(300);
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      []
    );

    // Validation check
    await page.getByLabel(/Phone/i).fill('12');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText(/Valid phone number is required/i)).toBeVisible();

    // Valid submit redirects to /volunteer/dashboard
    await page.getByLabel(/Phone/i).fill('+92 300 1234567');
    await page.getByLabel(/Department/i).fill('Computer Science');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/volunteer\/dashboard/);
  });
});
