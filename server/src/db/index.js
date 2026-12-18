import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');
const schemaPath = path.resolve(serverRoot, '../database/schema.sql');

let dbDriver = null; // 'pg' | 'pglite'
let pgPool = null;
let pgliteInstance = null;
let initPromise = null;

/**
 * Initializes the PostgreSQL connection:
 * - Uses node-postgres (pg.Pool) when DATABASE_URL is configured (Supabase / Render).
 * - Falls back to persistent embedded PostgreSQL (@electric-sql/pglite) locally or in memory during tests.
 */
export async function initDb({ memory = false } = {}) {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const databaseUrl = process.env.DATABASE_URL?.trim();

    if (databaseUrl && !memory && process.env.NODE_ENV !== 'test') {
      dbDriver = 'pg';
      const isLocalhost =
        databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
      pgPool = new pg.Pool({
        connectionString: databaseUrl,
        ssl: isLocalhost ? false : { rejectUnauthorized: false }
      });
      await pgPool.query('SELECT 1');
      console.log('[DB] Connected to remote PostgreSQL (Supabase / DATABASE_URL)');
    } else {
      dbDriver = 'pglite';
      if (memory || process.env.NODE_ENV === 'test') {
        pgliteInstance = new PGlite();
        console.log('[DB] Initialized in-memory PostgreSQL (PGlite test instance)');
      } else {
        const dataDir = path.join(serverRoot, '.pgdata');
        fs.mkdirSync(dataDir, { recursive: true });
        pgliteInstance = new PGlite(dataDir);
        console.log(`[DB] Connected to local persistent PostgreSQL (${dataDir})`);
      }
      await pgliteInstance.waitReady;
    }

    // Apply PostgreSQL DDL schema idempotently
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    if (dbDriver === 'pg') {
      await pgPool.query(schemaSql);
    } else {
      await pgliteInstance.exec(schemaSql);
    }

    return { driver: dbDriver };
  })();

  return initPromise;
}

/**
 * Executes a parameterized PostgreSQL query ($1, $2, ...) against either Supabase pg.Pool or local PGlite.
 */
export async function query(text, params = []) {
  if (!initPromise) {
    await initDb();
  } else {
    await initPromise;
  }

  if (dbDriver === 'pg') {
    const res = await pgPool.query(text, params);
    return {
      rows: res.rows,
      rowCount: res.rowCount ?? res.rows.length
    };
  }

  const res = await pgliteInstance.query(text, params);
  return {
    rows: res.rows,
    rowCount: res.affectedRows ?? res.rows.length
  };
}

/**
 * Executes raw multi-statement SQL script (for schema resets or bulk SQL seeding).
 */
export async function execSql(sqlText) {
  if (!initPromise) {
    await initDb();
  } else {
    await initPromise;
  }

  if (dbDriver === 'pg') {
    return pgPool.query(sqlText);
  }
  return pgliteInstance.exec(sqlText);
}

export function getDbMode() {
  return dbDriver || (process.env.DATABASE_URL?.trim() ? 'pg' : 'pglite');
}
