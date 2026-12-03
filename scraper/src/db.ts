import pg from 'pg';
import { SCHEMA_SQL } from '../../db/schema.ts';

const { Pool, types } = pg;
types.setTypeParser(20, (v: string) => Number(v));
types.setTypeParser(1700, (v: string) => Number(v));
types.setTypeParser(1082, (v: string) => v);

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Add it as a GitHub Actions secret.');
  process.exit(1);
}

export const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4 });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function q<T = any>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool.query(text, params as unknown[]);
  return res.rows as T[];
}

export async function ensureSchema() {
  await pool.query(SCHEMA_SQL);
}
