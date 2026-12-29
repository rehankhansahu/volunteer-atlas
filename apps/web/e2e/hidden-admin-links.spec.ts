import { expect, test } from '@playwright/test';

const PUBLIC_PATHS = [
  '/',
  '/volunteer/login',
  '/volunteer/register',
  '/verify',
  '/does-not-exist-404',
];

test.describe('Hidden Admin Entry Points', () => {
  for (const vp of [
    { name: 'desktop', width: 1366, height: 768 },
    { name: 'mobile-375', width: 375, height: 812 },
  ]) {
    test(`no public page exposes /admin links (${vp.name})`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const path of PUBLIC_PATHS) {
        await page.goto(path, { waitUntil: 'domcontentloaded' });
        const adminLinks = await page.locator('a[href*="/admin"]').count();
        expect(adminLinks, `Found /admin link on ${path} (${vp.name})`).toBe(0);
      }
    });
  }

  test('/sitemap.xml and /robots.txt do not mention admin', async ({ request }) => {
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    expect((await sitemap.text()).toLowerCase()).not.toContain('admin');

    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect((await robots.text()).toLowerCase()).not.toContain('admin');
  });

  test('/admin/login works directly, has Sign in & Register tabs, and renders noindex metadata', async ({
    page,
  }) => {
    await page.goto('/admin/login', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Sign in/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Register/i })).toBeVisible();

    const robotsMeta = await page.locator('meta[name="robots"]').first().getAttribute('content');
    expect(robotsMeta?.toLowerCase() ?? '').toContain('noindex');
    expect(robotsMeta?.toLowerCase() ?? '').toContain('nofollow');
  });
});
