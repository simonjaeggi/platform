import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/** Any Drizzle Postgres database, or a transaction on one: node-postgres in production, PGlite in development and tests. */
// biome-ignore lint/suspicious/noExplicitAny: matches any app schema
export type Db<TSchema extends Record<string, unknown> = any> = PgDatabase<PgQueryResultHKT, TSchema>;

/** Every database here uses snake_case columns, so schemas can use camelCase keys without naming each column. */
const casing = "snake_case" as const;

export interface PostgresOptions<TSchema> {
  /** postgres:// connection string. */
  url: string;
  schema: TSchema;
  /** Pool size. Small on purpose: serverless instances each get their own pool. Default 3. */
  max?: number;
}

/**
 * A node-postgres pool. On Vercel the pool is attached to the function (`attachDatabasePool`), so idle connections are
 * closed before the instance is suspended; elsewhere that does nothing.
 */
export async function openPostgres<TSchema extends Record<string, unknown>>({
  url,
  schema,
  max = 3,
}: PostgresOptions<TSchema>): Promise<Db<TSchema>> {
  const [{ default: pg }, { drizzle }, { attachDatabasePool }] = await Promise.all([
    import("pg"),
    import("drizzle-orm/node-postgres"),
    import("@vercel/functions"),
  ]);
  const pool = new pg.Pool({ connectionString: url, max });
  attachDatabasePool(pool);
  return drizzle(pool, { schema, casing });
}

export interface PgliteOptions<TSchema> {
  schema: TSchema;
  /** Where to keep the data. Undefined: in memory (tests). Parent folders are created. */
  dataDir?: string;
  /** Drizzle migrations to apply on open, e.g. "drizzle". Undefined: none. */
  migrationsFolder?: string;
}

/** PGlite: a real Postgres running in-process, for development and tests. */
export async function openPglite<TSchema extends Record<string, unknown>>({
  schema,
  dataDir,
  migrationsFolder,
}: PgliteOptions<TSchema>): Promise<Db<TSchema>> {
  if (dataDir) (await import("node:fs")).mkdirSync(dataDir, { recursive: true }); // PGlite doesn't create parents
  const [{ PGlite }, { drizzle }] = await Promise.all([import("@electric-sql/pglite"), import("drizzle-orm/pglite")]);
  const db = drizzle(new PGlite(dataDir), { schema, casing });
  if (migrationsFolder) {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db, { migrationsFolder });
  }
  return db as unknown as Db<TSchema>;
}

export interface OpenDbOptions<TSchema> {
  /** DATABASE_URL. Missing: PGlite (refused when NODE_ENV is production). */
  url?: string | undefined;
  schema: TSchema;
  max?: number;
  /** PGlite settings for development. Defaults: data in .data/pglite, migrations from drizzle/. */
  dev?: { dataDir?: string; migrationsFolder?: string };
}

/**
 * Opens the app's database: Postgres when there is a URL, otherwise PGlite with its migrations applied. Production
 * migrations are a deploy step (`drizzle-kit migrate`), never run on a request.
 */
export function openDb<TSchema extends Record<string, unknown>>({
  url,
  schema,
  max,
  dev = {},
}: OpenDbOptions<TSchema>): Promise<Db<TSchema>> {
  if (url) return openPostgres({ url, schema, ...(max === undefined ? {} : { max }) });
  if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is not set.");
  return openPglite({
    schema,
    dataDir: dev.dataDir ?? ".data/pglite",
    migrationsFolder: dev.migrationsFolder ?? "drizzle",
  });
}
