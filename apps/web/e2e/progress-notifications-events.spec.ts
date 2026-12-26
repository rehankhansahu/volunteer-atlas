import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

async function mockVolunteerSession(page: import('@playwright/test').Page) {
  await page.route('**/api/v1/platform/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { readOnly: false, updatedAt: null, updatedBy: null } }),
    });
  });
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          accessToken: 'mock-vol-token',
          user: {
            id: 'vol-1',
            tenantId: 't-1',
            tenantSlug: 'comsats-welfare',
            tenantName: 'COMSATS Welfare Society',
            role: 'VOLUNTEER',
            name: 'Ayesha Khan',
            username: null,
            email: 'ayesha@test.local',
            phone: '+923001112233',
            department: 'CS',
            profileCompleted: true,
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

async function mockAdminSession(page: import('@playwright/test').Page) {
  await page.route('**/api/v1/platform/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: { readOnly: false, updatedAt: null, updatedBy: null } }),
    });
  });
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: {
          accessToken: 'mock-adm-token',
          user: {
            id: 'adm-1',
            tenantId: 't-1',
            tenantSlug: 'comsats-welfare',
            tenantName: 'COMSATS Welfare Society',
            role: 'TENANT_ADMIN',
            name: 'Org Admin',
            username: 'admin_cui',
            email: 'admin@test.local',
            phone: '+923001112233',
            department: 'Admin',
            profileCompleted: true,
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

test.describe('Progress Tracking, Notification Bell, and Event Times (PKT)', () => {
  test('Volunteer Notification Bell shows badge, dropdown, mark all read, mute toggle, and /volunteer/progress passes axe', async ({
    page,
  }) => {
    let unread = 2;
    await mockVolunteerSession(page);

    // Mock AudioContext to confirm no sound plays on initial page load
    await page.addInitScript(() => {
      (window as unknown as { __audioCount: number }).__audioCount = 0;
      class FakeAudioContext {
        state = 'running';
        currentTime = 0;
        destination = {};
        resume() {
          return Promise.resolve();
        }
        createOscillator() {
          (window as unknown as { __audioCount: number }).__audioCount += 1;
          return {
            type: 'sine',
            frequency: { setValueAtTime: () => undefined },
            connect: () => undefined,
            start: () => undefined,
            stop: () => undefined,
          };
        }
        createGain() {
          return {
            gain: {
              setValueAtTime: () => undefined,
              exponentialRampToValueAtTime: () => undefined,
            },
            connect: () => undefined,
          };
        }
      }
      (window as unknown as { AudioContext: typeof FakeAudioContext }).AudioContext =
        FakeAudioContext;
    });

    await page.route(/\/api\/v1\/notifications(\/|\?|$)/, async (route) => {
      if (route.request().method() === 'POST' && route.request().url().includes('/read-all')) {
        unread = 0;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { updatedCount: 2 } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [
            {
              id: 'n-1',
              tenant_id: 't-1',
              user_id: 'vol-1',
              type: 'APP_APPROVED',
              title: 'Application Approved',
              body: 'You are approved for Tech Expo 2027.',
              link: '/volunteer/progress',
              read_at: unread === 0 ? new Date().toISOString() : null,
              created_at: new Date().toISOString(),
            },
            {
              id: 'n-2',
              tenant_id: 't-1',
              user_id: 'vol-1',
              type: 'ROLE_ASSIGNED',
              title: 'Role Assigned',
              body: 'Assigned role: Stage Lead.',
              link: '/volunteer/roles',
              read_at: unread === 0 ? new Date().toISOString() : null,
              created_at: new Date().toISOString(),
            },
          ],
          unreadCount: unread,
          meta: { page: 1, limit: 10, total: 2, totalPages: 1 },
        }),
      });
    });

    await page.route('**/api/v1/progress/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            summary: { totalEvents: 1, completedEvents: 0, totalHours: 2.5, averageProgress: 50 },
            items: [
              {
                event_id: 'e-1',
                event_name: 'Tech Expo 2027',
                event_date: '2027-01-10',
                start_at: '2027-01-10T04:00:00.000Z',
                end_at: '2027-01-10T12:00:00.000Z',
                venue: 'Main Hall',
                event_status: 'UPCOMING',
                progress_id: 'p-1',
                status: 'IN_PROGRESS',
                progress_percent: 50,
                hours_contributed: 2.5,
                admin_note: 'Good pace',
                tasks: [
                  {
                    id: 'tk-1',
                    title: 'Check-in Desk',
                    description: 'Welcome attendees',
                    weight: 1,
                    sort_order: 1,
                    completed: true,
                    completed_by: 'VOLUNTEER',
                    verified_by_admin: false,
                  },
                  {
                    id: 'tk-2',
                    title: 'Closing Cleanup',
                    description: null,
                    weight: 1,
                    sort_order: 2,
                    completed: false,
                    completed_by: null,
                    verified_by_admin: false,
                  },
                ],
              },
            ],
          },
        }),
      });
    });

    await page.goto('/volunteer/progress', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('notif-badge')).toHaveText('2');
    // Silent on initial load
    const audioCount = await page.evaluate(
      () => (window as unknown as { __audioCount: number }).__audioCount
    );
    expect(audioCount).toBe(0);

    // Open bell dropdown, test mute toggle & mark all read
    await page.getByRole('button', { name: /Notifications \(2 unread\)/i }).click();
    await expect(page.getByText('Application Approved')).toBeVisible();
    await page.getByRole('button', { name: /Mute notification sound/i }).click();
    await expect(page.getByRole('button', { name: /Unmute notification sound/i })).toBeVisible();
    await page.getByRole('button', { name: /Mark all read/i }).click();
    await expect(page.getByTestId('notif-badge')).toHaveCount(0);
    await page.keyboard.press('Escape');

    // Verify PKT event schedule text & axe in light/dark
    await expect(page.getByText(/PKT/i)).toBeVisible();
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      await page.waitForTimeout(400);
      const axe = await new AxeBuilder({ page }).analyze();
      const serious = axe.violations.filter((v) =>
        ['serious', 'critical'].includes(v.impact ?? '')
      );
      expect(serious, `axe violations in ${theme}`).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow).toBe(false);
    }
  });

  test('Admin event create validates PKT start/end times and /admin/progress/[eventId] renders cleanly', async ({
    page,
  }) => {
    await mockAdminSession(page);
    await page.route('**/api/v1/invitations/preview', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            eligibleCount: 0,
            immediateEstimate: 0,
            queuedEstimate: 0,
            dailyUsed: 0,
            dailyCap: 250,
          },
        }),
      });
    });

    await page.goto('/admin/events/create', { waitUntil: 'networkidle' });
    await page.getByLabel(/Event Name/i).fill('PKT Validation Event');
    await page.getByLabel(/Start Date & Time \(PKT\)/i).fill('2027-05-10T17:00');
    await page.getByLabel(/End Date & Time \(PKT\)/i).fill('2027-05-10T09:00');
    await page.getByLabel(/Venue/i).fill('Main Auditorium');
    await page.getByLabel(/Description/i).fill('Testing PKT start and end validation rules.');
    await page.getByLabel(/Required Volunteers/i).fill('10');
    await page.getByRole('button', { name: /Create Event/i }).click();
    await expect(page.getByText(/after start date & time/i)).toBeVisible();

    // Admin progress detail page
    await page.route('**/api/v1/progress/events/e-1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            event: {
              id: 'e-1',
              event_name: 'Tech Expo 2027',
              event_date: '2027-01-10',
              start_at: '2027-01-10T04:00:00.000Z',
              end_at: '2027-01-10T12:00:00.000Z',
              venue: 'Main Hall',
              status: 'UPCOMING',
            },
            tasks: [
              {
                id: 'tk-1',
                tenant_id: 't-1',
                event_id: 'e-1',
                title: 'Check-in Desk',
                description: null,
                weight: 1,
                sort_order: 1,
                created_at: new Date().toISOString(),
              },
            ],
            volunteers: [
              {
                volunteer_id: 'vol-1',
                volunteer_name: 'Ayesha Khan',
                volunteer_email: 'ayesha@test.local',
                department: 'CS',
                attendance_status: 'present',
                progress_id: 'p-1',
                status: 'IN_PROGRESS',
                progress_percent: 50,
                hours_contributed: 2,
                admin_note: null,
                updated_at: null,
                completions: [],
              },
            ],
          },
        }),
      });
    });

    await page.goto('/admin/progress/e-1', { waitUntil: 'networkidle' });
    await expect(page.getByText('Attendance (Read-only)')).toBeVisible();
    await expect(page.getByText('Present', { exact: true })).toBeVisible();

    // Ensure existing attendance link is still present in AdminShell sidebar
    await expect(page.getByRole('link', { name: /Attendance$/ })).toBeVisible();
  });

  test('Existing attendance routes remain intact', async ({ page }) => {
    await mockVolunteerSession(page);
    await page.route(/\/api\/v1\/notifications(\/|\?|$)/, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          unreadCount: 0,
          meta: { page: 1, limit: 10, total: 0, totalPages: 1 },
        }),
      });
    });
    await page.route('**/api/v1/attendance/me*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [] }),
      });
    });

    await page.goto('/volunteer/attendance', { waitUntil: 'networkidle' });
    await expect(page.getByRole('link', { name: 'My Attendance' })).toBeVisible();
  });
});
