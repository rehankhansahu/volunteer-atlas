import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Telegram Connect & Admin Automation UI', () => {
  test('Volunteer dashboard shows Connect Telegram button and generates t.me deep link', async ({
    page,
  }) => {
    await page.goto('/volunteer/login');
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page
      .getByPlaceholder('ayesha.khan@comsats-welfare.org')
      .fill('ayesha.khan@comsats-welfare.org');
    await page.getByPlaceholder('Your password').fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(/\/volunteer\/dashboard/);
    await expect(page.getByText('Telegram Notifications')).toBeVisible();

    const connectBtn = page.getByRole('button', { name: /Connect Telegram/i });
    await expect(connectBtn).toBeVisible();
    await connectBtn.click();

    const deepLink = page.locator('a[href^="https://t.me/"]');
    await expect(deepLink).toBeVisible();
    const href = await deepLink.getAttribute('href');
    expect(href).toMatch(/^https:\/\/t\.me\/[A-Za-z0-9_]+\?start=[A-Za-z0-9_-]+$/);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    const axe = await new AxeBuilder({ page }).analyze();
    const seriousOrCritical = axe.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical'
    );
    expect(seriousOrCritical).toEqual([]);
  });

  test('Admin automation page works in Light/Dark mode, saves settings, and triggers test webhook', async ({
    page,
  }) => {
    await page.goto('/admin/login');
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByPlaceholder('admin_cui').fill('admin_cui');
    await page.getByPlaceholder('Your password').fill('AtlasAdmin#2026');
    await page.getByRole('button', { name: 'Login as Admin' }).click();

    await expect(page).toHaveURL(/\/admin\/dashboard/);
    // Intercept automation settings API so E2E never mutates live production tenant webhook
    await page.route('**/api/v1/automation/settings', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              settings: {
                webhookUrl: 'https://cloud.activepieces.com/api/v1/webhooks/e2e-sample',
                enabled: false,
                applicationApproved: true,
                applicationRejected: true,
                eventReminder: true,
                hasSigningSecret: true,
                signingSecretPrefix: 'vas_e2e1',
                updatedAt: new Date().toISOString(),
              },
              deliveries: [],
            },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            settings: {
              webhookUrl: 'https://cloud.activepieces.com/api/v1/webhooks/e2e-sample',
              enabled: true,
              applicationApproved: true,
              applicationRejected: true,
              eventReminder: true,
              hasSigningSecret: true,
              signingSecretPrefix: 'vas_e2e1',
              updatedAt: new Date().toISOString(),
            },
            signingSecret: null,
          },
        }),
      });
    });
    await page.route('**/api/v1/automation/settings/test', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            deliveryId: 'e2e-del-1',
            status: 'success',
            attempts: 1,
            responseCode: 200,
            lastError: null,
          },
        }),
      });
    });

    await page.getByRole('link', { name: 'Automation' }).click();
    await expect(page).toHaveURL(/\/admin\/automation/);

    await expect(page.getByText('Telegram & Activepieces Automation')).toBeVisible();

    // Light mode axe + overflow check
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'light';
    });
    await page.waitForTimeout(300);
    let axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      []
    );

    // Dark mode axe + overflow check
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await page.waitForTimeout(300);
    axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual(
      []
    );

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);

    // Save settings + test button interaction
    await page
      .getByLabel('Activepieces Webhook URL (HTTPS only)')
      .fill('https://cloud.activepieces.com/api/v1/webhooks/e2e-sample');
    await page.getByRole('button', { name: /Save Settings/i }).click();
    await expect(page.getByText('Automation settings saved successfully.')).toBeVisible();

    const testBtn = page.getByRole('button', { name: /Send Test Message/i });
    await expect(testBtn).toBeEnabled();
    await testBtn.click();
    await expect(page.getByText(/Test webhook (delivered|failed)/i)).toBeVisible();
  });
});
