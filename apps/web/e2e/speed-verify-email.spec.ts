import { expect, test } from '@playwright/test';

test.describe('Speed optimizations & /admin/verify-email retry flow', () => {
  test('/admin/verify-email retries automatically on 504 and shows success state', async ({
    page,
  }) => {
    let calls = 0;
    await page.route('**/api/v1/org-registrations/verify-email*', async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 504,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'TIMEOUT', message: 'Gateway Timeout' } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: { message: 'Email verified! Your organization request is pending review.' },
        }),
      });
    });

    await page.goto('/admin/verify-email?token=mock-token-123', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/dobara koshish ho rahi hai/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Email Verified', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('link', { name: /Go to Admin Login/i })).toBeVisible();
    expect(calls).toBe(2);
  });

  test('/admin/verify-email shows clear error when token is missing', async ({ page }) => {
    await page.goto('/admin/verify-email', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Verification Failed')).toBeVisible();
    await expect(page.getByText(/token is missing/i)).toBeVisible();
  });
});
