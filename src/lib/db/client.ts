import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

export type Database = ReturnType<typeof drizzle<typeof schema>>;

let cached: Database | undefined;

/** D1 binding dari wrangler. Dipakai di SSR dan endpoint. */
export function getDb(): Database {
  if (!cached) cached = drizzle(env.DB, { schema });
  return cached;
}

export { schema };
