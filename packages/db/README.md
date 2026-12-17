# @bottomstearablesesameremover/db

Drizzle on Postgres, the same way in every app: one call to open the database, per-user row-level security and soft
deletes.

```bash
pnpm add @bottomstearablesesameremover/db drizzle-orm pg
pnpm add -D @electric-sql/pglite drizzle-kit
```

`drizzle-orm` is a peer dependency. `pg` is needed where there is a `DATABASE_URL` (production), `@electric-sql/pglite`
where there isn't (development and tests).

## Open

```ts
import { type Db, openDb, openPglite } from "@bottomstearablesesameremover/db";
import * as schema from "./schema.ts";

export type AppDb = Db<typeof schema>;

// DATABASE_URL set: a small node-postgres pool, attached to the Vercel function so idle connections close cleanly.
// Not set: PGlite in .data/pglite with drizzle/ migrations applied. Refused when NODE_ENV is production.
const db = await openDb({ url: process.env.DATABASE_URL, schema });

// Tests: in memory, migrated.
const testDb = await openPglite({ schema, migrationsFolder: "drizzle" });
```

Columns are snake_case in the database, camelCase in the schema. Production migrations are a deploy step
(`drizzle-kit migrate`), never run on a request.

## Per-user rows (row-level security)

Postgres itself only shows a user their own rows, so a query that forgets `where user_id = …` still leaks nothing.

```ts
// schema.ts: the policy, generated into the migration by drizzle-kit
export const tasks = pgTable(
  "tasks",
  { id: integer().primaryKey().generatedAlwaysAsIdentity(), userId: text().notNull(), title: text().notNull() },
  (t) => [ownRows(t.userId)],
).enableRLS();
```

The table owner skips policies, so requests switch to a role without that right. Create it once in a custom
migration (`pnpm drizzle-kit generate --custom --name rls_role`), pasting the output of
`rlsRoleSql("app_rls", ["tasks"])`. Run it again (or add a migration) when tables are added.

```ts
// every request that touches user data
const rows = await withUser(db, userId, (tx) => tx.select().from(tasks).where(eq(tasks.userId, userId)), {
  role: "app_rls",
});
```

`withUser` opens a transaction, sets `app.user_id` for the policies and switches to the role; both end with the
transaction. Keep the explicit filter as well: two layers.

## Soft delete

```ts
export const notes = pgTable("notes", { /* … */ deletedAt: softDeleteColumn() });

await db.select().from(notes).where(notDeleted(notes)); // live rows
await softDelete(db, notes, eq(notes.id, id)); // → 1 if it was live, 0 otherwise
await restore(db, notes, eq(notes.id, id));
await db.select().from(notes).where(onlyDeleted(notes)); // trash
```

## Exports

| Export                                                                   | What                                                                |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `openDb`, `openPostgres`, `openPglite`, `Db`                             | Opening the database; `Db<Schema>` fits a database or a transaction |
| `ownRows`, `rlsRoleSql`, `withUser`, `Tx`                                | Row-level security per user                                         |
| `currentUserId`, `USER_SETTING`, `STATEMENT_BREAKPOINT`                  | The parts underneath, for custom policies                           |
| `softDeleteColumn`, `notDeleted`, `onlyDeleted`, `softDelete`, `restore` | Soft deletes                                                        |
