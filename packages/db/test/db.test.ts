import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { eq, sql } from "drizzle-orm";
import { integer, pgTable, text } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Db,
  notDeleted,
  onlyDeleted,
  openDb,
  openPglite,
  openPostgres,
  ownRows,
  restore,
  rlsRoleSql,
  STATEMENT_BREAKPOINT,
  softDelete,
  softDeleteColumn,
  withUser,
} from "../src/index.ts";

const notes = pgTable(
  "notes",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: text().notNull(),
    title: text().notNull(),
    deletedAt: softDeleteColumn(),
  },
  (t) => [ownRows(t.userId)],
).enableRLS();
const schema = { notes };
const ROLE = "app_rls";
const statements = (file: string) => file.split(STATEMENT_BREAKPOINT);

/** What drizzle-kit would write as the first migration, plus the role migration. */
async function migrationSql(): Promise<string[]> {
  const empty = generateDrizzleJson({}, undefined, undefined, "snake_case");
  const current = generateDrizzleJson(schema, empty.id, undefined, "snake_case");
  return [...(await generateMigration(empty, current)), ...statements(rlsRoleSql(ROLE, ["notes"]))];
}

describe("row-level security", () => {
  let db: Db<typeof schema>;

  beforeAll(async () => {
    db = await openPglite({ schema });
    for (const statement of await migrationSql()) await db.execute(sql.raw(statement));
    await db.insert(notes).values([
      { userId: "ann", title: "ann's" },
      { userId: "bob", title: "bob's" },
    ]);
  });

  it("generates the policy from the schema", async () => {
    const statements = (await migrationSql()).join("\n");
    expect(statements).toContain("ENABLE ROW LEVEL SECURITY");
    expect(statements).toContain(`current_setting('app.user_id', true)`);
  });

  it("shows a user only their own rows", async () => {
    const rows = await withUser(db, "ann", (tx) => tx.select().from(notes), { role: ROLE });
    expect(rows.map((r) => r.title)).toEqual(["ann's"]);
  });

  it("refuses writing rows for someone else", async () => {
    await expect(
      withUser(db, "ann", (tx) => tx.insert(notes).values({ userId: "bob", title: "forged" }), { role: ROLE }),
    ).rejects.toThrow();
    const changed = await withUser(
      db,
      "ann",
      (tx) => tx.update(notes).set({ title: "x" }).where(eq(notes.userId, "bob")).returning(),
      { role: ROLE },
    );
    expect(changed).toEqual([]);
  });

  it("lets a user write their own rows, and ends the scope with the transaction", async () => {
    await withUser(db, "bob", (tx) => tx.insert(notes).values({ userId: "bob", title: "bob's 2" }), { role: ROLE });
    const result = (await db.execute(
      sql`select current_setting('app.user_id', true) as uid, current_user as role`,
    )) as unknown as { rows: { uid: string | null; role: string }[] };
    const [after] = result.rows;
    expect(after?.uid ?? "").toBe("");
    expect(after?.role).not.toBe(ROLE);
  });

  it("shows nothing when no user is set", async () => {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql.raw(`set local role ${ROLE}`));
      return tx.select().from(notes);
    });
    expect(rows).toEqual([]);
  });

  it("needs a user id and checks names", async () => {
    await expect(withUser(db, "", async () => 1)).rejects.toThrow("needs a user id");
    await expect(withUser(db, "ann", async () => 1, { role: 'x"; drop table notes; --' })).rejects.toThrow(
      "Invalid role name",
    );
    expect(() => rlsRoleSql("ok", ["bad name"])).toThrow("Invalid table name");
  });

  // The database above runs as a superuser, who may switch to any role; on Neon the app's user is an ordinary owner.
  it("lets an ordinary database owner switch to the role", async () => {
    const own = await openPglite({ schema });
    await own.execute(sql.raw("create role deployer login createrole"));
    await own.execute(sql.raw("grant all on schema public to deployer"));
    await own.execute(sql.raw("set session authorization deployer"));
    const migration = await migrationSql();
    for (const s of [...migration, ...statements(rlsRoleSql(ROLE, ["notes"]))]) await own.execute(sql.raw(s));
    expect(await withUser(own, "ann", (tx) => tx.select().from(notes), { role: ROLE })).toEqual([]);
  });

  it("can run the role migration twice", async () => {
    for (const s of statements(rlsRoleSql(ROLE, ["notes"]))) await db.execute(sql.raw(s));
  });
});

describe("soft delete", () => {
  const items = pgTable("items", {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    deletedAt: softDeleteColumn(),
  });
  let db: Db<{ items: typeof items }>;

  beforeAll(async () => {
    db = await openPglite({ schema: { items } });
    await db.execute(
      sql`create table items (id integer primary key generated always as identity, name text not null, deleted_at timestamptz)`,
    );
    await db.insert(items).values([{ name: "a" }, { name: "b" }]);
  });

  it("hides removed rows and brings them back", async () => {
    expect(await softDelete(db, items, eq(items.name, "a"))).toBe(1);
    expect(await softDelete(db, items, eq(items.name, "a"))).toBe(0); // already removed
    expect((await db.select().from(items).where(notDeleted(items))).map((r) => r.name)).toEqual(["b"]);
    const [trashed] = await db.select().from(items).where(onlyDeleted(items));
    expect(trashed?.deletedAt).toBeInstanceOf(Date);

    expect(await restore(db, items, eq(items.name, "a"))).toBe(1);
    expect(await restore(db, items, eq(items.name, "a"))).toBe(0);
    expect(await db.select().from(items).where(notDeleted(items))).toHaveLength(2);
  });

  it("works inside a transaction", async () => {
    await db
      .transaction(async (tx) => {
        expect(await softDelete(tx, items)).toBe(2);
        tx.rollback();
      })
      .catch(() => {});
    expect(await db.select().from(items).where(notDeleted(items))).toHaveLength(2);
  });
});

describe("opening", () => {
  let server: PGLiteSocketServer;
  let port: number;

  beforeAll(async () => {
    const pglite = await PGlite.create();
    await drizzle(pglite).execute(sql`create table items (id integer primary key, name text not null)`);
    server = new PGLiteSocketServer({ db: pglite, port: 0, host: "127.0.0.1" });
    await server.start();
    port = Number((server as unknown as { server: { address(): { port: number } } }).server.address().port);
  });
  afterAll(() => server.stop());

  it("connects to Postgres with a pool, snake_case columns", async () => {
    const items = pgTable("items", { id: integer().primaryKey(), name: text().notNull() });
    const db = await openPostgres({ url: `postgres://postgres@127.0.0.1:${port}/postgres`, schema: { items }, max: 1 });
    await db.insert(items).values({ id: 1, name: "a" });
    expect(await db.select().from(items)).toEqual([{ id: 1, name: "a" }]);
    await (db as unknown as { $client: { end(): Promise<void> } }).$client.end();
  });

  it("refuses PGlite in production", async () => {
    const before = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(() => openDb({ url: undefined, schema })).toThrow("DATABASE_URL is not set.");
    } finally {
      process.env.NODE_ENV = before;
    }
  });
});
