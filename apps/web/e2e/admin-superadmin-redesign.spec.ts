import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Unified Admin Auth & Hidden SuperAdmin Login', () => {
  test('/admin/login has Sign in & Register tabs, zero SuperAdmin mention, active org dropdown, and fits 1366x768', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/admin/login', { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Register' })).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText.toLowerCase()).not.toContain('superadmin');
    expect(bodyText.toLowerCase()).not.toContain('super admin');

    // Desktop Sign in fits in one viewport without vertical or horizontal overflow
    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    // Organization dropdown contains active orgs
    const orgOptions = await page.locator('#tenantSlug option').allInnerTexts();
    expect(orgOptions.some((o) => o.includes('comsats-welfare'))).toBe(true);
    expect(orgOptions.some((o) => o.includes('alkhidmat-youth'))).toBe(true);

    // Switch to Register tab: no Organization dropdown, org fields + Google button visible
    await page.getByRole('tab', { name: 'Register' }).click();
    await expect(page).toHaveURL(/\/admin\/login\?tab=register/);
    await expect(page.locator('#tenantSlug')).toHaveCount(0);
    await expect(
      page.getByText('Main ek nayi organization register karwana chahta hoon')
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();

    // Validation works on empty Google register click
    await page.getByRole('button', { name: /Continue with Google/i }).click();
    await expect(page.getByText(/Please fill all required organization details/i)).toBeVisible();

    // Light & Dark axe check on /admin/login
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

  test('/admin/register redirects permanently to /admin/login?tab=register', async ({ page }) => {
    await page.goto('/admin/register');
    await expect(page).toHaveURL(/\/admin\/login\?tab=register/);
    await expect(page.getByRole('tab', { name: 'Register' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  test('/superadmin/login is hidden from sitemap, robots, and home page, has noindex, and fits 1366x768', async ({
    page,
    request,
  }) => {
    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    expect(await sitemapRes.text()).not.toContain('superadmin');

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).not.toContain('superadmin');

    await page.goto('/', { waitUntil: 'networkidle' });
    expect(await page.locator('a[href*="superadmin"]').count()).toBe(0);

    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/superadmin/login', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: 'Platform Sign In' })).toBeVisible();
    await expect(page.locator('#tenantSlug')).toHaveCount(0);

    const robotsMeta = await page.locator('meta[name="robots"]').getAttribute('content');
    expect(robotsMeta).toContain('noindex');
    expect(robotsMeta).toContain('nofollow');

    const metrics = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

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
});
