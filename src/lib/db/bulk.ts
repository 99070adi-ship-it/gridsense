/** Bulk insert through one JSON parameter; much faster than thousands of bind params. */
import { getTableColumns, getTableName, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Db } from "./client";

export async function bulkInsert<T extends PgTable>(
  db: Db,
  table: T,
  rows: T["$inferInsert"][],
  onConflict: SQL = sql``,
) {
  if (rows.length === 0) return;
  const columns = Object.entries(getTableColumns(table)).filter(([key]) =>
    rows.some((r) => (r as Record<string, unknown>)[key] !== undefined),
  );
  const names = sql.raw(columns.map(([, c]) => `"${c.name}"`).join(", "));
  const shape = sql.raw(columns.map(([, c]) => `"${c.name}" ${c.getSQLType()}`).join(", "));
  const name = sql.raw(`"${getTableName(table)}"`);
  for (let i = 0; i < rows.length; i += 5000) {
    const json = JSON.stringify(
      rows
        .slice(i, i + 5000)
        .map((r) => Object.fromEntries(columns.map(([k, c]) => [c.name, (r as Record<string, unknown>)[k]]))),
    );
    await db.execute(
      sql`insert into ${name} (${names}) select ${names} from jsonb_to_recordset(${json}::text::jsonb) as x(${shape}) ${onConflict}`,
    );
  }
}
