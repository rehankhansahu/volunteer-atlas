import bcrypt from 'bcryptjs';
import { createDirectPool } from '../config/database.js';

const BCRYPT_ROUNDS = 12;

export async function runSeed(): Promise<void> {
  const pool = createDirectPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const superHash = await bcrypt.hash('AtlasSuper#2026', BCRYPT_ROUNDS);
    const adminHash = await bcrypt.hash('AtlasAdmin#2026', BCRYPT_ROUNDS);
    const volHash = await bcrypt.hash('AtlasVol#2026', BCRYPT_ROUNDS);

    const tenantConfigs = [
      {
        name: 'COMSATS Welfare Society',
        slug: 'comsats-welfare',
        tagline: 'Empowering campus community service and student-led outreach',
        users: [
          {
            role: 'SUPER_ADMIN',
            name: 'Platform Super Admin (CUI)',
            username: 'superadmin_cui',
            email: 'superadmin@comsats-welfare.org',
            phone: '+92 300 1110001',
            department: 'Platform Operations',
            hash: superHash,
          },
          {
            role: 'TENANT_ADMIN',
            name: 'Dr.Tariq Mehmood',
            username: 'admin_cui',
            email: 'admin@comsats-welfare.org',
            phone: '+92 300 1110002',
            department: 'Student Affairs',
            hash: adminHash,
          },
          {
            role: 'VOLUNTEER',
            name: 'Ayesha Khan',
            username: null,
            email: 'ayesha.khan@comsats-welfare.org',
            phone: '+92 301 2220001',
            department: 'Computer Science',
            hash: volHash,
          },
          {
            role: 'VOLUNTEER',
            name: 'Bilal Ahmed',
            username: null,
            email: 'bilal.ahmed@comsats-welfare.org',
            phone: '+92 301 2220002',
            department: 'Software Engineering',
            hash: volHash,
          },
        ],
        events: [
          {
            event_name: 'COMSATS Tech & Career Expo 2026',
            event_date: '2026-12-28',
            venue: 'Jinnah Auditorium, CUI Islamabad',
            description:
              'About the Event\nAnnual industry-academia career expo hosting 60+ tech employers and student project showcases.\n\nWhat Volunteers Will Do\nManage guest check-in desks, guide corporate delegates, and coordinate auditorium transitions.\n\nBenefits of Joining\nVerified participation certificate, leadership experience, and direct industry networking.',
            required_volunteers: 25,
          },
          {
            event_name: 'Winter Warmth & Blood Donation Drive',
            event_date: '2027-01-10',
            venue: 'Central Lawn, CUI Campus',
            description:
              'About the Event\nCampus-wide humanitarian drive supporting local shelters and regional blood banks.\n\nWhat Volunteers Will Do\nAssist medical screening queues, distribute winter kits, and maintain donor records.\n\nBenefits of Joining\nCommunity service hours, first-aid orientation, and official Volunteer Atlas certificate.',
            required_volunteers: 18,
          },
        ],
      },
      {
        name: 'Al-Khidmat Youth Corps',
        slug: 'alkhidmat-youth',
        tagline: 'Coordinating civic relief, education camps, and medical volunteers',
        users: [
          {
            role: 'SUPER_ADMIN',
            name: 'Platform Super Admin (AK)',
            username: 'superadmin_ak',
            email: 'superadmin@alkhidmat-youth.org',
            phone: '+92 321 3330001',
            department: 'Platform Operations',
            hash: superHash,
          },
          {
            role: 'TENANT_ADMIN',
            name: 'Saad Qureshi',
            username: 'admin_ak',
            email: 'admin@alkhidmat-youth.org',
            phone: '+92 321 3330002',
            department: 'Chapter Operations',
            hash: adminHash,
          },
          {
            role: 'VOLUNTEER',
            name: 'Zara Malik',
            username: null,
            email: 'zara.malik@alkhidmat-youth.org',
            phone: '+92 333 4440001',
            department: 'Public Health',
            hash: volHash,
          },
          {
            role: 'VOLUNTEER',
            name: 'Omar Farooq',
            username: null,
            email: 'omar.farooq@alkhidmat-youth.org',
            phone: '+92 333 4440002',
            department: 'Civil Engineering',
            hash: volHash,
          },
        ],
        events: [
          {
            event_name: 'Free Eye & Medical Screening Camp',
            event_date: '2027-01-05',
            venue: 'Al-Khidmat Community Center, Rawalpindi',
            description:
              'About the Event\nFull-day community health camp offering free vision tests, consultations, and medicine distribution.\n\nWhat Volunteers Will Do\nRegister patients, manage pharmacy queues, and assist doctors with triage logistics.\n\nBenefits of Joining\nField operations training and verified digital participation certificate.',
            required_volunteers: 20,
          },
          {
            event_name: 'STEM Literacy Weekend Workshop',
            event_date: '2027-01-18',
            venue: 'Model School Hall, Sector G-9',
            description:
              'About the Event\nInteractive coding and science workshop for 150+ underprivileged middle-school students.\n\nWhat Volunteers Will Do\nFacilitate hands-on lab stations, mentor student teams, and document workshop highlights.\n\nBenefits of Joining\nTeaching mentorship credits and official recognition certificate.',
            required_volunteers: 15,
          },
        ],
      },
    ];

    for (const cfg of tenantConfigs) {
      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, tagline)
         VALUES ($1, $2, $3)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, tagline = EXCLUDED.tagline
         RETURNING id`,
        [cfg.name, cfg.slug, cfg.tagline]
      );
      const tenantId = tenantRes.rows[0].id;

      const userIdsByEmail = new Map<string, string>();
      let adminUserId: string | null = null;
      const volunteerIds: string[] = [];

      for (const u of cfg.users) {
        const userRes = await client.query<{ id: string }>(
          `INSERT INTO users (tenant_id, role, name, username, email, phone, department, password_hash)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (tenant_id, email) DO UPDATE
             SET role = EXCLUDED.role,
                 name = EXCLUDED.name,
                 username = EXCLUDED.username,
                 phone = EXCLUDED.phone,
                 department = EXCLUDED.department
           RETURNING id`,
          [tenantId, u.role, u.name, u.username, u.email, u.phone, u.department, u.hash]
        );
        const uid = userRes.rows[0].id;
        userIdsByEmail.set(u.email, uid);
        if (u.role === 'TENANT_ADMIN') adminUserId = uid;
        if (u.role === 'VOLUNTEER') volunteerIds.push(uid);
      }

      const eventIds: string[] = [];
      for (const ev of cfg.events) {
        const existingEv = await client.query<{ id: string }>(
          `SELECT id FROM events WHERE tenant_id = $1 AND event_name = $2 LIMIT 1`,
          [tenantId, ev.event_name]
        );
        if (existingEv.rowCount && existingEv.rowCount > 0) {
          eventIds.push(existingEv.rows[0].id);
        } else {
          const evRes = await client.query<{ id: string }>(
            `INSERT INTO events (tenant_id, created_by, event_name, event_date, venue, description, required_volunteers)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING id`,
            [
              tenantId,
              adminUserId,
              ev.event_name,
              ev.event_date,
              ev.venue,
              ev.description,
              ev.required_volunteers,
            ]
          );
          eventIds.push(evRes.rows[0].id);
        }
      }

      // Seed applications, role assignments, attendance, and certificate for first event + first volunteer
      if (eventIds.length >= 2 && volunteerIds.length >= 2 && adminUserId) {
        const [ev1, ev2] = eventIds;
        const [vol1, vol2] = volunteerIds;

        // vol1 approved for ev1, pending for ev2; vol2 pending for ev1
        await client.query(
          `INSERT INTO event_applications (tenant_id, volunteer_id, event_id, status, reviewed_by, reviewed_at)
           VALUES ($1, $2, $3, 'approved', $4, NOW())
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO NOTHING`,
          [tenantId, vol1, ev1, adminUserId]
        );
        await client.query(
          `INSERT INTO event_applications (tenant_id, volunteer_id, event_id, status)
           VALUES ($1, $2, $3, 'pending')
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO NOTHING`,
          [tenantId, vol1, ev2]
        );
        await client.query(
          `INSERT INTO event_applications (tenant_id, volunteer_id, event_id, status)
           VALUES ($1, $2, $3, 'pending')
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO NOTHING`,
          [tenantId, vol2, ev1]
        );

        await client.query(
          `INSERT INTO role_assignments (tenant_id, volunteer_id, event_id, role_name, assigned_by)
           VALUES ($1, $2, $3, 'Registration Desk', $4)
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO NOTHING`,
          [tenantId, vol1, ev1, adminUserId]
        );

        await client.query(
          `INSERT INTO attendance (tenant_id, volunteer_id, event_id, attendance_status, marked_by)
           VALUES ($1, $2, $3, 'present', $4)
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO NOTHING`,
          [tenantId, vol1, ev1, adminUserId]
        );

        const certCode = `VA-${cfg.slug.slice(0, 3).toUpperCase()}-000001`;
        await client.query(
          `INSERT INTO certificates (tenant_id, volunteer_id, event_id, certificate_code, issue_date, pdf_status, pdf_generated_at)
           VALUES ($1, $2, $3, $4, CURRENT_DATE, 'generated', NOW())
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO NOTHING`,
          [tenantId, vol1, ev1, certCode]
        );
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runSeed()
    .then(() => {
      process.stdout.write('Seeded 2 tenants with 3 roles each and sample domain records.\n');
    })
    .catch((err: unknown) => {
      process.stderr.write(`Seed failed: ${String(err)}\n`);
      process.exit(1);
    });
}
