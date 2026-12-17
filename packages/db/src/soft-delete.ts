import { and, isNotNull, isNull, type SQL } from "drizzle-orm";
import { type AnyPgColumn, type PgTable, timestamp } from "drizzle-orm/pg-core";
import type { Db } from "./client.ts";

// Soft delete: removing a row sets deleted_at instead, so it can be restored and references stay intact.
// Every read of such a table filters with notDeleted(table).

/** The column, in a schema: `deletedAt: softDeleteColumn()`. Null while the row is live. */
export const softDeleteColumn = () => timestamp({ withTimezone: true });

/** A table with a `deletedAt` column. */
export type SoftDeletable = PgTable & { deletedAt: AnyPgColumn };

/** Live rows only. */
export const notDeleted = (table: SoftDeletable): SQL => isNull(table.deletedAt);

/** Removed rows only (a trash view). */
export const onlyDeleted = (table: SoftDeletable): SQL => isNotNull(table.deletedAt);

async function setDeletedAt(db: Db, table: SoftDeletable, value: Date | null, where: SQL | undefined, state: SQL) {
  const rows = await db
    .update(table)
    .set({ deletedAt: value } as never)
    .where(and(where, state))
    .returning({ deletedAt: table.deletedAt });
  return rows.length;
}

/** Marks the live rows matching `where` as removed. Resolves to how many were. */
export const softDelete = (db: Db, table: SoftDeletable, where?: SQL): Promise<number> =>
  setDeletedAt(db, table, new Date(), where, notDeleted(table));

/** Brings removed rows matching `where` back. Resolves to how many came back. */
export const restore = (db: Db, table: SoftDeletable, where?: SQL): Promise<number> =>
  setDeletedAt(db, table, null, where, onlyDeleted(table));
