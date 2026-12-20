import { type SQL, sql } from "drizzle-orm";
import { type AnyPgColumn, type PgRole, pgPolicy } from "drizzle-orm/pg-core";
import type { Db } from "./client.ts";

// Per-user row-level security (RLS): Postgres itself only shows a user their own rows.
//  1. In the schema, tables with a user column get `ownRows(t.userId)`; drizzle-kit generates the policy.
//  2. A custom migration (`drizzle-kit generate --custom`) holds `rlsRoleSql(role, tables)`: a role without the owner's
//     rights, since the table owner skips the policies.
//  3. Requests run their queries in `withUser(db, userId, tx => ...)`, which says who the user is and switches to the role.
// Keep filtering by user in the queries too: RLS is the second layer, for the query that forgets.

/** The setting that holds the current user's id for the transaction. */
export const USER_SETTING = "app.user_id";

/** How drizzle-kit separates statements in a migration file. */
export const STATEMENT_BREAKPOINT = "--> statement-breakpoint";

const settingName = /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/;
const roleName = /^[a-z_][a-z0-9_]*$/;

function checked(value: string, pattern: RegExp, what: string): string {
  if (!pattern.test(value)) throw new Error(`Invalid ${what}: ${value}`);
  return value;
}

/** The current user's id as SQL, or null outside withUser(). */
export const currentUserId = (setting = USER_SETTING): SQL =>
  sql.raw(`current_setting('${checked(setting, settingName, "setting name")}', true)`);

/** The policy for a table: rows are read and written only when `column` is the current user. */
export function ownRows(
  column: AnyPgColumn,
  { name = "own_rows", setting = USER_SETTING, to }: { name?: string; setting?: string; to?: string | PgRole } = {},
) {
  const own = sql`${column} = ${currentUserId(setting)}`;
  return pgPolicy(name, { as: "permissive", for: "all", ...(to ? { to } : {}), using: own, withCheck: own });
}

/**
 * SQL for a custom migration: creates `role` (no login, no bypass), lets the connecting user switch to it and lets it
 * use `tables`. Safe to run again. Statements are separated the way drizzle-kit's migration files are.
 */
export function rlsRoleSql(role: string, tables: string[]): string {
  const r = checked(role, roleName, "role name");
  const list = tables.map((t) => `"${checked(t, roleName, "table name")}"`).join(", ");
  return `do $$ begin
  if not exists (select 1 from pg_roles where rolname = '${r}') then create role "${r}" nologin; end if;
end $$;
--> statement-breakpoint
do $$ begin
  -- since Postgres 16, creating a role makes its creator a member who may not switch to it (set_option is false), so
  -- being a member isn't enough: grant it unless switching is already allowed
  if not exists (select 1 from pg_auth_members m join pg_roles r on r.oid = m.roleid
                 where r.rolname = '${r}' and m.set_option
                   and m.member = (select oid from pg_roles where rolname = current_user)) then
    execute 'grant "${r}" to ' || quote_ident(current_user);
  end if;
end $$;
--> statement-breakpoint
grant select, insert, update, delete on ${list} to "${r}";
--> statement-breakpoint
grant usage, select on all sequences in schema public to "${r}";
`;
}

/** The transaction withUser() hands to its callback. */
// biome-ignore lint/suspicious/noExplicitAny: matches any app schema
export type Tx<TSchema extends Record<string, unknown> = any> = Parameters<
  Parameters<Db<TSchema>["transaction"]>[0]
>[0];

export interface WithUserOptions {
  /** The role from rlsRoleSql(). Without it the policies apply only when the app doesn't connect as the table owner. */
  role?: string;
  setting?: string;
}

/** Runs `fn` as this user: one transaction, the user id set for the policies, the restricted role switched on. */
export async function withUser<TSchema extends Record<string, unknown>, T>(
  db: Db<TSchema>,
  userId: string,
  fn: (tx: Tx<TSchema>) => Promise<T>,
  { role, setting = USER_SETTING }: WithUserOptions = {},
): Promise<T> {
  if (!userId) throw new Error("withUser() needs a user id.");
  checked(setting, settingName, "setting name");
  const switchRole = role ? sql.raw(`set local role "${checked(role, roleName, "role name")}"`) : undefined;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config(${setting}, ${userId}, true)`);
    if (switchRole) await tx.execute(switchRole);
    return fn(tx);
  });
}
