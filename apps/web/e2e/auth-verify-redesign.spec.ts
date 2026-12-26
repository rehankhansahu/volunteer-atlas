import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ARTIFACT_SCREENSHOT_DIR = path.resolve(
  'C:/Users/Rehan.Khan.Sahu/.gemini/antigravity/brain/550d2faa-27cf-4c4a-8444-648292d408a8/scratch/screenshots'
);

const DESKTOP_VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1280x720', width: 1280, height: 720 },
] as const;

const MOBILE_VIEWPORTS = [
  { name: '768x1024', width: 768, height: 1024 },
  { name: '375x667', width: 375, height: 667 },
] as const;

const REDESIGNED_ROUTES = [
  { key: 'volunteer-login', url: '/volunteer/login', expectedText: 'Welcome back' },
  { key: 'volunteer-register', url: '/volunteer/register', expectedText: 'Create your account' },
  { key: 'admin-login', url: '/admin/login', expectedText: 'Admin' },
  { key: 'verify-index', url: '/verify', expectedText: 'Certificate Verification' },
  { key: 'verify-valid', url: '/verify/VA-COM-000001', expectedText: 'Verified Certificate' },
  { key: 'verify-invalid', url: '/verify/VA-INVALID-9999', expectedText: 'Certificate Not Found' },
  { key: 'auth-callback', url: '/auth/callback?error=cancelled', expectedText: 'Sign-In Failed' },
] as const;

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((chosenTheme) => {
    try {
      window.localStorage.setItem('va_theme', chosenTheme);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.theme = chosenTheme;
  }, theme);
}

async function applyThemeLive(page: Page, theme: 'light' | 'dark') {
  await page.evaluate((chosenTheme) => {
    try {
      window.localStorage.setItem('va_theme', chosenTheme);
    } catch {
      // Ignore storage errors
    }
    document.documentElement.dataset.theme = chosenTheme;
  }, theme);
}

async function assertInputFocusAndSpotlight(page: Page, label: string) {
  // Check spotlight rules: page-level overlay OFF, right form column OFF, ONLY left brand panel has .spotlight
  const spotlightCheck = await page.evaluate(() => {
    const root = document.documentElement;
    const spotOverlay = document.querySelector('.spot');
    const leftAside = document.querySelector('main aside');
    const allSpotlightEls = Array.from(document.querySelectorAll('.spotlight'));
    const rightFormCol = leftAside?.nextElementSibling ?? null;
    return {
      dataSpotlight: root.dataset.spotlight ?? null,
      hasSpotOverlay: Boolean(spotOverlay),
      leftHasSpotlight: leftAside?.classList.contains('spotlight') ?? false,
      rightHasSpotlight: rightFormCol?.classList.contains('spotlight') ?? false,
      spotlightCount: allSpotlightEls.length,
    };
  });

  expect(spotlightCheck.dataSpotlight, `${label} data-spotlight`).toBe('off');
  expect(spotlightCheck.hasSpotOverlay, `${label} global .spot absent`).toBe(false);
  expect(spotlightCheck.leftHasSpotlight, `${label} left brand panel spotlight ON`).toBe(true);
  expect(spotlightCheck.rightHasSpotlight, `${label} right form panel spotlight OFF`).toBe(false);
  expect(spotlightCheck.spotlightCount, `${label} only left brand panel spotlights`).toBe(1);

  // Move mouse on left branding panel and verify --x / --y CSS coordinates update
  const leftBox = await page.locator('main aside').boundingBox();
  if (leftBox) {
    const boundsCheck = await page.evaluate(() => {
      const aside = document.querySelector('main aside');
      const tab1 = aside?.querySelector('[aria-label="Slide 1 of 3"]');
      const brandImg = aside?.querySelector('img[alt="Volunteer Atlas"]');
      const aRect = aside?.getBoundingClientRect();
      const tRect = tab1?.getBoundingClientRect();
      const bRect = brandImg?.getBoundingClientRect();
      return {
        asideTop: aRect?.top ?? 0,
        asideBottom: aRect?.bottom ?? 0,
        dotBottom: tRect?.bottom ?? 0,
        brandTop: bRect?.top ?? 0,
      };
    });
    expect(boundsCheck.dotBottom, `${label} slide dots unclipped inside aside`).toBeLessThanOrEqual(
      boundsCheck.asideBottom + 1
    );
    expect(boundsCheck.brandTop, `${label} brand mark pinned near top`).toBeLessThanOrEqual(
      boundsCheck.asideTop + 140
    );

    await page.mouse.move(leftBox.x + leftBox.width / 2, leftBox.y + leftBox.height / 2);
    const leftCoords = await page.locator('main aside').evaluate((el) => ({
      x: el.style.getPropertyValue('--x'),
      y: el.style.getPropertyValue('--y'),
    }));
    expect(leftCoords.x, `${label} left spotlight --x set on hover`).toMatch(/px$/);
    expect(leftCoords.y, `${label} left spotlight --y set on hover`).toMatch(/px$/);
  }

  // If a visible input/select exists, focus it and verify unified Clean Pro focus style
  const firstField = page
    .locator('main input:not([type="checkbox"]):not([type="radio"]), main select, main textarea')
    .first();
  if ((await firstField.count()) > 0 && (await firstField.isVisible())) {
    await firstField.focus();
    await expect(firstField, `${label} input focus border = var(--ac)`).toHaveCSS(
      'border-color',
      'rgb(99, 102, 241)'
    );
    await expect(firstField, `${label} input radius = 8px`).toHaveCSS('border-radius', '8px');
    await expect(firstField, `${label} no browser default outline`).toHaveCSS(
      'outline-style',
      'none'
    );
    const fieldFocus = await firstField.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        boxShadow: s.boxShadow,
        parentBorderWidth: el.parentElement
          ? getComputedStyle(el.parentElement).borderWidth
          : '0px',
      };
    });

    expect(fieldFocus.boxShadow, `${label} soft focus ring box-shadow`).not.toBe('none');
    expect(fieldFocus.parentBorderWidth, `${label} no extra double-border wrapper`).toBe('0px');
  }

  // Footer font size >= 14px + link attributes + axe-core
  const creditLink = page.locator('footer a[href*="muhammad-rehan-portfolio"]');
  await expect(creditLink, `${label} footer developer credit link visible`).toBeVisible();
  await expect(creditLink).toHaveAttribute('target', '_blank');
  await expect(creditLink).toHaveAttribute('rel', /noopener/);
  const creditFontSize = await creditLink.evaluate((el) =>
    parseFloat(getComputedStyle(el).fontSize)
  );
  expect(creditFontSize, `${label} footer credit font >= 14px`).toBeGreaterThanOrEqual(14);

  const axeResults = await new AxeBuilder({ page }).analyze();
  const seriousOrCritical = axeResults.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical'
  );
  expect(
    seriousOrCritical,
    `${label} axe serious/critical violations: ${JSON.stringify(
      seriousOrCritical.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))
    )}`
  ).toHaveLength(0);
}

const createdTestEmails: string[] = [];

test.describe('Auth & Verify Redesign Verification', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_SCREENSHOT_DIR, { recursive: true });
  });

  test.afterAll(async () => {
    if (createdTestEmails.length === 0) return;
    const saUser = process.env.E2E_SUPERADMIN_USERNAME;
    const saPass = process.env.E2E_SUPERADMIN_PASSWORD;
    const apiBase = process.env.E2E_API_URL || 'http://127.0.0.1:4000/api/v1';
    if (!saUser || !saPass) return;
    try {
      const loginRes = await fetch(`${apiBase}/auth/superadmin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: saUser, password: saPass }),
      });
      if (!loginRes.ok) return;
      const loginJson = (await loginRes.json()) as { data?: { accessToken?: string } };
      const token = loginJson.data?.accessToken;
      if (!token) return;
      const volsRes = await fetch(`${apiBase}/volunteers?limit=100`, {
        headers: { Authorization: `Bearer ${token}`, 'x-tenant-id': 'comsats-welfare' },
      });
      if (!volsRes.ok) return;
      const volsJson = (await volsRes.json()) as { data?: Array<{ id: string; email: string }> };
      const emailSet = new Set(createdTestEmails.map((e) => e.toLowerCase()));
      for (const v of volsJson.data ?? []) {
        if (emailSet.has(v.email.toLowerCase()) && v.email.startsWith('e2e.vol.')) {
          await fetch(`${apiBase}/users/${encodeURIComponent(v.id)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}`, 'x-tenant-id': 'comsats-welfare' },
          });
        }
      }
    } catch {
      // Best-effort cleanup; never mask test outcome
    }
  });

  test('One-page desktop fit, mobile layout, Light/Dark themes, input focus, spotlight & axe across all 6 routes', async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext();
    const page = await context.newPage();

    for (const route of REDESIGNED_ROUTES) {
      for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width: 1280, height: 720 });
        await setTheme(page, theme);
        await page.goto(route.url, { waitUntil: 'networkidle' });
        await applyThemeLive(page, theme);
        await page.waitForTimeout(320);
        await expect(page.getByText(route.expectedText).first()).toBeVisible();

        await assertInputFocusAndSpotlight(page, `${route.key} [${theme}]`);

        await page.screenshot({
          path: path.join(ARTIFACT_SCREENSHOT_DIR, `${route.key}-desktop-${theme}.png`),
        });

        for (const vp of DESKTOP_VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          const metrics = await page.evaluate(() => {
            const footer = document.querySelector('footer');
            const main = document.querySelector('main');
            const card = main?.firstElementChild ?? null;
            const footerRect = footer?.getBoundingClientRect();
            const cardRect = card?.getBoundingClientRect();
            return {
              scrollHeight: document.documentElement.scrollHeight,
              innerHeight: window.innerHeight,
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
              hasFooter: Boolean(footerRect),
              footerTop: footerRect?.top ?? -1,
              footerBottom: footerRect?.bottom ?? -1,
              cardBottom: cardRect?.bottom ?? -1,
            };
          });

          expect(
            metrics.scrollHeight,
            `${route.key} [${theme}] @ ${vp.name} scrollHeight <= innerHeight`
          ).toBeLessThanOrEqual(vp.height === 720 ? metrics.innerHeight + 24 : metrics.innerHeight);

          expect(
            metrics.scrollWidth,
            `${route.key} [${theme}] @ ${vp.name} scrollWidth <= innerWidth`
          ).toBeLessThanOrEqual(metrics.innerWidth);

          expect(metrics.hasFooter).toBe(true);
          expect(metrics.footerTop).toBeGreaterThanOrEqual(0);
          expect(metrics.footerBottom).toBeLessThanOrEqual(metrics.innerHeight + 1);
          expect(metrics.footerTop).toBeGreaterThanOrEqual(metrics.cardBottom - 1);
        }

        for (const vp of MOBILE_VIEWPORTS) {
          await page.setViewportSize({ width: vp.width, height: vp.height });
          const mobileMetrics = await page.evaluate(() => {
            const footer = document.querySelector('footer');
            const main = document.querySelector('main');
            const card = main?.firstElementChild ?? null;
            const footerRect = footer?.getBoundingClientRect();
            const cardRect = card?.getBoundingClientRect();
            return {
              scrollWidth: document.documentElement.scrollWidth,
              clientWidth: document.documentElement.clientWidth,
              hasFooter: Boolean(footerRect),
              footerTop: footerRect?.top ?? -1,
              cardBottom: cardRect?.bottom ?? -1,
            };
          });

          expect(
            mobileMetrics.scrollWidth,
            `${route.key} [${theme}] @ ${vp.name} no horizontal overflow`
          ).toBeLessThanOrEqual(mobileMetrics.clientWidth);
          expect(mobileMetrics.hasFooter).toBe(true);
          expect(mobileMetrics.footerTop).toBeGreaterThanOrEqual(mobileMetrics.cardBottom - 1);

          if (vp.width === 375) {
            await page.screenshot({
              path: path.join(ARTIFACT_SCREENSHOT_DIR, `${route.key}-mobile-${theme}.png`),
            });
          }
        }
      }
    }

    await context.close();
  });

  test('Slide dots, pause on hover, keyboard Tab/eye toggle, reduced-motion & validation states', async ({
    browser,
  }) => {
    const normalContext = await browser.newContext();
    const page = await normalContext.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/volunteer/login', { waitUntil: 'networkidle' });

    // Slides & Dots: active pill wider than inactive dot, clicking switches slide, hover pauses progress bar
    const tab1 = page.getByRole('tab', { name: 'Slide 1 of 3' });
    const tab2 = page.getByRole('tab', { name: 'Slide 2 of 3' });
    await expect(tab1).toHaveAttribute('aria-selected', 'true');
    const dotWidths = await page.evaluate(() => {
      const t1 = document.querySelector('[aria-label="Slide 1 of 3"] span');
      const t2 = document.querySelector('[aria-label="Slide 2 of 3"] span');
      return {
        activeWidth: t1?.getBoundingClientRect().width ?? 0,
        inactiveWidth: t2?.getBoundingClientRect().width ?? 0,
      };
    });
    expect(dotWidths.activeWidth).toBeGreaterThan(dotWidths.inactiveWidth);
    expect(dotWidths.inactiveWidth).toBeGreaterThanOrEqual(7.5);

    await tab2.click();
    await expect(tab2).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('02 / 03')).toBeVisible();

    await page.locator('main aside').hover();
    await expect(page.locator('.auth-slide-progress-paused')).toHaveCount(1);

    // Google OAuth href present on volunteer login
    const googleLink = page.getByRole('link', { name: /Continue with Google/i });
    await expect(googleLink).toBeVisible();
    await expect(googleLink).toHaveAttribute(
      'href',
      '/api/v1/auth/oauth/google?tenant=comsats-welfare'
    );

    // Inline Zod validation on empty submit
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page.getByText('Please enter a valid email address')).toBeVisible();
    await expect(page.getByText('Password is required')).toBeVisible();

    // Tabbing advances focus cleanly across Organization -> Email -> Password -> Eye toggle
    await page.getByLabel('Organization').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('textbox', { name: /Email Address/i })).toBeFocused();
    await page.keyboard.press('Tab');
    const passwordInput = page.getByRole('textbox', { name: /^Password/i });
    await expect(passwordInput).toBeFocused();
    await page.keyboard.press('Tab');
    const toggleBtn = page.getByRole('button', { name: 'Show Password' });
    await expect(toggleBtn).toBeFocused();

    // Password eye toggle works via keyboard Space
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await page.keyboard.press('Space');
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', { name: 'Hide Password' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Wrong password error shows cleanly via Enter without crash
    await page
      .getByRole('textbox', { name: /Email Address/i })
      .fill('ayesha.khan@comsats-welfare.org');
    await passwordInput.fill('WrongPass123!');
    await passwordInput.press('Enter');
    await expect(page.locator('[role="alert"], .bi-exclamation-triangle').first()).toBeVisible();

    // Admin login has NO Google OAuth button
    await page.goto('/admin/login', { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: /Continue with Google/i })).toHaveCount(0);
    await normalContext.close();

    // Reduced motion check: panel animations disabled, manual slide dots still work
    const reducedContext = await browser.newContext({ reducedMotion: 'reduce' });
    const reducedPage = await reducedContext.newPage();
    await reducedPage.setViewportSize({ width: 1280, height: 720 });
    await reducedPage.goto('/volunteer/login', { waitUntil: 'networkidle' });
    const reducedAnims = await reducedPage.evaluate(() => {
      const orb = document.querySelector('.auth-orb-a');
      const bar = document.querySelector('.auth-slide-progress-fill');
      return {
        orbAnim: orb ? getComputedStyle(orb).animationName : null,
        barAnim: bar ? getComputedStyle(bar).animationName : null,
      };
    });
    expect(reducedAnims.orbAnim).toBe('none');
    expect(reducedAnims.barAnim).toBe('none');
    await reducedPage.getByRole('tab', { name: 'Slide 3 of 3' }).click();
    await expect(reducedPage.getByText('03 / 03')).toBeVisible();
    await reducedContext.close();
  });

  test('End-to-end seed & registration flows: ?next= redirect, SuperAdmin & Verify lookup', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    // 1. Volunteer Registration flow
    const uniq = Date.now();
    const testEmail = `e2e.vol.${uniq}@comsats-welfare.org`;
    createdTestEmails.push(testEmail);
    await page.goto('/volunteer/register', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Full Name/i }).fill(`E2E Volunteer ${uniq}`);
    await page.getByRole('textbox', { name: /Department/i }).fill('Computer Science');
    await page.getByRole('textbox', { name: /Email Address/i }).fill(testEmail);
    await page.getByRole('textbox', { name: /Phone Number/i }).fill('+92 300 5550199');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasVol#2026');
    await page.getByRole('textbox', { name: /Confirm Password/i }).fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/volunteer\/dashboard/);

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');

    // 2. Volunteer Login with ?next=/volunteer/certificates
    await page.goto('/volunteer/login?next=/volunteer/certificates', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page
      .getByRole('textbox', { name: /Email Address/i })
      .fill('ayesha.khan@comsats-welfare.org');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/volunteer\/certificates/);

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');

    // 3. Hidden SuperAdmin Login redirects to /admin/super/tenants & logout returns to /superadmin/login
    const saUser = process.env.E2E_SUPERADMIN_USERNAME;
    const saPass = process.env.E2E_SUPERADMIN_PASSWORD;
    if (!saUser || !saPass) {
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
    }
    await page.goto('/superadmin/login', { waitUntil: 'networkidle' });
    await page.getByRole('textbox', { name: /Username/i }).fill(saUser || 'mock_superadmin');
    await page.getByRole('textbox', { name: /^Password/i }).fill(saPass || 'MockPass#1234');
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin\/super\/tenants/);

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/superadmin\/login/);

    // 4. Admin Login default dashboard redirect
    await page.goto('/admin/login', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Username or Email/i }).fill('admin_cui');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasAdmin#2026');
    await page.locator('form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/admin\/dashboard/);

    // 5. Public Verify form lookup -> Valid & Invalid states
    await page.goto('/verify', { waitUntil: 'networkidle' });
    await page.getByLabel('Certificate Code').fill('VA-COM-000001');
    await page.getByRole('button', { name: 'Verify Certificate' }).click();
    await expect(page).toHaveURL(/\/verify\/VA-COM-000001/);
    await expect(page.getByText('Verified Certificate')).toBeVisible();
    await expect(page.getByText('Ayesha Khan')).toBeVisible();
    await expect(page.getByText('ayesha.khan@comsats-welfare.org')).toHaveCount(0);

    await page.goto('/verify/VA-INVALID-9999', { waitUntil: 'networkidle' });
    await expect(page.getByText('Certificate Not Found')).toBeVisible();
  });
});
