import { env } from 'cloudflare:workers';
import { type SQL } from 'drizzle-orm';
import { getDb } from './client';

/** Satu D1 batch = satu transaksi atomik. */
export function runBatch(statements: SQL[]): Promise<unknown> {
  const dialect = (getDb() as unknown as {
    dialect: { sqlToQuery: (query: SQL) => { sql: string; params: unknown[] } };
  }).dialect;
  const prepared = statements.map((query) => {
    const built = dialect.sqlToQuery(query);
    return env.DB.prepare(built.sql).bind(...(built.params as never[]));
  });
  return env.DB.batch(prepared);
}
