import pg from 'pg';
import { createApp, deleteExpiredPositions, migrateDown, migrateUp } from './app.ts';
import { createState } from './state.ts';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({ connectionString: url });

switch (process.argv[2]) {
  case 'migrate-up':
    await migrateUp(pool);
    await pool.end();
    break;
  case 'migrate-down':
    await migrateDown(pool);
    await pool.end();
    break;
  case 'prune-positions':
    await deleteExpiredPositions(pool);
    await pool.end();
    break;
  case 'serve': {
    const state = createState(pool, process.env['APP_ENV'] ?? '', process.env['DEV_AUTH_SECRET'] ?? '');
    setInterval(() => {
      deleteExpiredPositions(pool).catch((e: unknown) => console.error('position expiry failed:', e));
    }, 60_000);
    createApp(state).listen(3000, '127.0.0.1');
    break;
  }
  default:
    console.error('usage: node src/main.ts migrate-up|migrate-down|prune-positions|serve');
    process.exitCode = 2;
    await pool.end();
}
