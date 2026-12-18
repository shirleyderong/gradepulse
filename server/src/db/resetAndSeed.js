import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb, query } from './index.js';
import { seedDatabase } from './seedData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const seedSqlPath = path.resolve(__dirname, '../../../database/seed.sql');

function escapeSqlValue(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(v);
  if (v instanceof Date) return `'${v.toISOString()}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
}

async function exportSeedSqlFile() {
  const tables = [
    ['users', 'user_id'],
    ['subjects', 'subject_id'],
    ['enrollments', 'enrollment_id'],
    ['grading_components', 'component_id'],
    ['assessments', 'assessment_id'],
    ['scores', 'score_id'],
    ['target_grades', 'target_id'],
    ['alerts', 'alert_id']
  ];

  let out = `-- ============================================================================
-- GradePulse Complete PostgreSQL Seed Script (Supabase SQL Editor Ready)
-- Run database/schema.sql first, then execute this script in Supabase SQL Editor.
-- Default Password for all sample accounts: Password123!
-- ============================================================================

TRUNCATE TABLE alerts, target_grades, scores, assessments, grading_components, enrollments, subjects, users
RESTART IDENTITY CASCADE;

`;

  for (const [table, pk] of tables) {
    const res = await query(`SELECT * FROM ${table} ORDER BY ${pk} ASC`);
    if (res.rows.length === 0) continue;
    const cols = Object.keys(res.rows[0]);
    out += `-- ${table.toUpperCase()} (${res.rows.length} rows)\n`;
    out += `INSERT INTO ${table} (${cols.join(', ')}) VALUES\n`;
    out +=
      res.rows
        .map((row) => `  (${cols.map((c) => escapeSqlValue(row[c])).join(', ')})`)
        .join(',\n') + ';\n\n';
  }

  for (const [table, pk] of tables) {
    out += `SELECT setval(pg_get_serial_sequence('${table}', '${pk}'), COALESCE((SELECT MAX(${pk}) FROM ${table}), 1));\n`;
  }

  fs.writeFileSync(seedSqlPath, out, 'utf8');
}

async function run() {
  await initDb();
  await seedDatabase({ forceReset: true });
  await exportSeedSqlFile();
  console.log('[Seed] GradePulse database reset, seeded, and exported to database/seed.sql.');
  process.exit(0);
}

run().catch((err) => {
  console.error('[Seed Error]', err);
  process.exit(1);
});
