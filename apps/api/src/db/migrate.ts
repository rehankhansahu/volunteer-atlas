import fs from 'node:fs/promises';
import path from 'node:path';
import { createDirectPool } from '../config/database.js';

async function resolveMigrationsDir(): Promise<string> {
  const localDir = path.join(__dirname, 'migrations');
  try {
    await fs.access(localDir);
    return localDir;
  } catch {
    return path.resolve(__dirname, '../../src/db/migrations');
  }
}

export async function runMigrations(): Promise<string[]> {
  const pool = createDirectPool();
  const applied: string[] = [];

  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = await resolveMigrationsDir();
    const files = (await fs.readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();

    for (const file of files) {
      const existing = await pool.query<{ version: string }>(
        'SELECT version FROM schema_migrations WHERE version = $1',
        [file]
      );
      if (existing.rowCount && existing.rowCount > 0) {
        continue;
      }

      const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    return applied;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      process.stdout.write(
        applied.length > 0
          ? `Applied migrations: ${applied.join(', ')}\n`
          : 'All migrations already applied.\n'
      );
    })
    .catch((err: unknown) => {
      process.stderr.write(`Migration failed: ${String(err)}\n`);
      process.exit(1);
    });
}
