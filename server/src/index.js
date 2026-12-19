import dotenv from 'dotenv';
import { initDb, query } from './db/index.js';
import { seedIfEmpty } from './db/seedData.js';
import { createApp } from './app.js';

dotenv.config();

const PORT = Number(process.env.PORT || 4000);

async function start() {
  // Fail fast instead of signing logins with the public development secret
  if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET?.trim()) {
    throw new Error('JWT_SECRET is not set. Add it to the server environment variables (Render > Environment).');
  }
  await initDb();
  const countRes = await query(`SELECT COUNT(*) AS count FROM users`);
  if (Number(countRes.rows[0]?.count || 0) === 0) {
    console.log('[Seed] Empty database detected - populating GradePulse sample academic data...');
    await seedIfEmpty();
  }

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`[GradePulse API] Listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start GradePulse API:', err);
  process.exit(1);
});
