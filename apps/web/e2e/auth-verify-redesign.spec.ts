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
  { key: 'admin-login', url: '/admin/login', expectedText: 'Admin Login' },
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
      // Ignore storage errors in private contexts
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

async function assertNoSpotlightAndValidContrast(page: Page, label: string) {
  const spotlightCheck = await page.evaluate(() => {
    const root = document.documentElement;
    const spotOverlay = document.querySelector('.spot');
    const panelGlowCards = document.querySelectorAll('.spotlight');
    return {
      dataSpotlight: root.dataset.spotlight ?? null,
      hasSpotOverlay: Boolean(spotOverlay),
      spotlightCardCount: panelGlowCards.length,
    };
  });

  expect(spotlightCheck.dataSpotlight, `${label} data-spotlight`).toBe('off');
  expect(spotlightCheck.hasSpotOverlay, `${label} .spot overlay absent`).toBe(false);
  expect(spotlightCheck.spotlightCardCount, `${label} .spotlight cards count`).toBe(0);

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

test.describe('Auth & Verify Redesign Verification', () => {
  test.beforeAll(() => {
    fs.mkdirSync(ARTIFACT_SCREENSHOT_DIR, { recursive: true });
  });

  test('One-page desktop fit, mobile layout, Light/Dark themes, spotlight off & axe accessibility across all 6 routes', async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext();
    const page = await context.newPage();

    for (const route of REDESIGNED_ROUTES) {
      for (const theme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width: 1280, height: 720 });
        await setTheme(page, theme);
        await page.goto(route.url, { waitUntil: 'networkidle' });
        await applyThemeLive(page, theme);
        await expect(page.getByText(route.expectedText).first()).toBeVisible();

        // Check spotlight OFF + 0 serious/critical axe violations in Light & Dark
        await assertNoSpotlightAndValidContrast(page, `${route.key} [${theme}]`);

        // Save 1280x720 desktop screenshot
        await page.screenshot({
          path: path.join(ARTIFACT_SCREENSHOT_DIR, `${route.key}-desktop-${theme}.png`),
        });

        // Desktop one-page fit checks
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
            `${route.key} [${theme}] @ ${vp.name} vertical scrollHeight <= innerHeight`
          ).toBeLessThanOrEqual(metrics.innerHeight);

          expect(
            metrics.scrollWidth,
            `${route.key} [${theme}] @ ${vp.name} horizontal scrollWidth <= innerWidth`
          ).toBeLessThanOrEqual(metrics.innerWidth);

          expect(metrics.hasFooter, `${route.key} @ ${vp.name} footer exists`).toBe(true);
          expect(
            metrics.footerTop,
            `${route.key} [${theme}] @ ${vp.name} footer inside viewport`
          ).toBeGreaterThanOrEqual(0);
          expect(
            metrics.footerBottom,
            `${route.key} [${theme}] @ ${vp.name} footer bottom <= viewport height`
          ).toBeLessThanOrEqual(metrics.innerHeight + 1);
          expect(
            metrics.footerTop,
            `${route.key} [${theme}] @ ${vp.name} footer does not overlap card`
          ).toBeGreaterThanOrEqual(metrics.cardBottom - 1);
        }

        // Mobile & tablet checks (natural vertical scroll allowed, zero horizontal overflow, footer clean)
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

  test('Keyboard navigation, password eye toggle, reduced-motion, Google OAuth & validation states', async ({
    browser,
  }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/volunteer/login', { waitUntil: 'networkidle' });

    // Reduced motion disables left-panel floating animations
    const floatAnimation = await page.evaluate(() => {
      const floatEl = document.querySelector('.auth-float-a');
      return floatEl ? getComputedStyle(floatEl).animationName : null;
    });
    expect(floatAnimation).toBe('none');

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

    await context.close();
  });

  test('End-to-end seed & registration flows: ?next= redirect, SuperAdmin, Verify lookup & dashboard spotlight', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    // 1. Volunteer Registration flow
    const uniq = Date.now();
    await page.goto('/volunteer/register', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Full Name/i }).fill(`E2E Volunteer ${uniq}`);
    await page.getByRole('textbox', { name: /Department/i }).fill('Computer Science');
    await page
      .getByRole('textbox', { name: /Email Address/i })
      .fill(`e2e.vol.${uniq}@comsats-welfare.org`);
    await page.getByRole('textbox', { name: /Phone Number/i }).fill('+92 300 5550199');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasVol#2026');
    await page.getByRole('textbox', { name: /Confirm Password/i }).fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Create Account' }).click();
    await expect(page).toHaveURL(/\/volunteer\/dashboard/);

    // 2. Volunteer Login with ?next=/volunteer/certificates + verify dashboard spotlight ON & opaque controls
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');

    await page.goto('/volunteer/login?next=/volunteer/certificates', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page
      .getByRole('textbox', { name: /Email Address/i })
      .fill('ayesha.khan@comsats-welfare.org');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasVol#2026');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/volunteer\/certificates/);

    await page.getByRole('link', { name: 'Dashboard' }).first().click();
    await expect(page).toHaveURL(/\/volunteer\/dashboard/);
    await expect(page.getByText('Welcome, Ayesha Khan!')).toBeVisible();
    const dashSpotlight = await page.evaluate(() => {
      const root = document.documentElement;
      const spot = document.querySelector('.spot');
      const cardCount = document.querySelectorAll('.spotlight').length;
      const btn = document.querySelector('button');
      return {
        dataSpotlight: root.dataset.spotlight ?? null,
        spotZ: spot ? getComputedStyle(spot).zIndex : null,
        cardCount,
        btnZ: btn ? getComputedStyle(btn).zIndex : null,
      };
    });
    expect(dashSpotlight.dataSpotlight).toBe('on');
    expect(dashSpotlight.spotZ).toBe('5');
    expect(dashSpotlight.cardCount).toBeGreaterThan(0);
    expect(Number(dashSpotlight.btnZ)).toBeGreaterThan(Number(dashSpotlight.spotZ));

    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');

    // 3. SuperAdmin Login with ?next=/admin/super/tenants
    await page.goto('/admin/login?next=/admin/super/tenants', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Username or Email/i }).fill('superadmin_cui');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasSuper#2026');
    await page.getByRole('button', { name: 'Login as Admin' }).click();
    await expect(page).toHaveURL(/\/admin\/super\/tenants/);

    // 4. Admin Login default dashboard redirect
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL('/');
    await page.goto('/admin/login', { waitUntil: 'networkidle' });
    await page.getByLabel('Organization').selectOption('comsats-welfare');
    await page.getByRole('textbox', { name: /Username or Email/i }).fill('admin_cui');
    await page.getByRole('textbox', { name: /^Password/i }).fill('AtlasAdmin#2026');
    await page.getByRole('button', { name: 'Login as Admin' }).click();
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
