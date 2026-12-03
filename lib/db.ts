import { Pool, types, type QueryResultRow } from 'pg';
import { SCHEMA_SQL } from '@/db/schema';

// bigint and numeric come back as strings by default; this app only deals in sizes that fit a JS number.
types.setTypeParser(20, (v) => Number(v)); // int8
types.setTypeParser(1700, (v) => Number(v)); // numeric
types.setTypeParser(1082, (v) => v); // date -> keep 'YYYY-MM-DD'

const g = globalThis as unknown as { __pfPool?: Pool; __pfSchema?: Promise<void> };

export function dbConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

function pool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  if (!g.__pfPool) {
    g.__pfPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 10_000 });
  }
  return g.__pfPool;
}

function ensureSchema(): Promise<void> {
  if (!g.__pfSchema) {
    g.__pfSchema = pool()
      .query(SCHEMA_SQL)
      .then(() => undefined)
      .catch((e) => {
        g.__pfSchema = undefined;
        throw e;
      });
  }
  return g.__pfSchema;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function q<T extends QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const res = await pool().query<T>(text, params as unknown[]);
  return res.rows;
}
