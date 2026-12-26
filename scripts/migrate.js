const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be configured');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2, connectionTimeoutMillis: 5000 });

async function main() {
  const migrationsDir = path.join(__dirname, '..', 'migrations');
  const migrations = fs.readdirSync(migrationsDir).filter((name) => /^\d+_[\w-]+\.sql$/.test(name)).sort();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const migration of migrations) {
      await client.query(fs.readFileSync(path.join(migrationsDir, migration), 'utf8'));
    }
    await client.query('COMMIT');
    process.stdout.write(`Database migrations applied: ${migrations.join(', ')}.\n`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
