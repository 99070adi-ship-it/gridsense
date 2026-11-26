/** Aggregate/filter an uploaded generic dataset. Column names are checked against the stored schema. */
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import type { DatasetColumn } from "@/lib/db/schema";
import { rows } from "./context";

export type DatasetQuery = {
  datasetId: string;
  select?: string[];
  filters?: {
    column: string;
    op: "=" | "!=" | ">" | ">=" | "<" | "<=" | "contains";
    value: string | number | boolean;
  }[];
  groupBy?: string[];
  aggregates?: { fn: "count" | "sum" | "avg" | "min" | "max"; column?: string }[];
  orderBy?: { column: string; direction?: "asc" | "desc" };
  limit?: number;
};

const OPS = { "=": sql`=`, "!=": sql`<>`, ">": sql`>`, ">=": sql`>=`, "<": sql`<`, "<=": sql`<=` };

export async function queryDataset(tx: Db, q: DatasetQuery) {
  const [dataset] = await rows<{ name: string; columns: DatasetColumn[]; rowCount: number }>(
    tx,
    sql`select name, columns, row_count as "rowCount" from datasets where id = ${q.datasetId}::uuid`,
  );
  if (!dataset) throw new Error("No such dataset.");
  const column = (name: string) => {
    const found = dataset.columns.find((c) => c.name === name);
    if (!found)
      throw new Error(`Unknown column "${name}". Columns: ${dataset.columns.map((c) => c.name).join(", ")}`);
    return found;
  };
  const text = (name: string) => sql`(data ->> ${column(name).name}::text)`;
  // Rows are validated on import, but a blank or odd cell must not abort the query.
  const numeric = (name: string) =>
    sql`(case when ${text(name)} ~ '^-?[0-9]+([.][0-9]+)?([eE][+-]?[0-9]+)?$' then ${text(name)}::float8 end)`;

  const where: SQL[] = [sql`dataset_id = ${q.datasetId}::uuid`];
  for (const f of q.filters ?? []) {
    if (f.op === "contains")
      where.push(sql`${text(f.column)} ilike ${"%" + String(f.value).replace(/[%_\\]/g, "\\$&") + "%"}`);
    else if (typeof f.value === "number") where.push(sql`${numeric(f.column)} ${OPS[f.op]} ${f.value}`);
    else where.push(sql`${text(f.column)} ${OPS[f.op]} ${String(f.value)}`);
  }

  const limit = Math.min(q.limit ?? 100, 500);
  const outputs: string[] = [];
  const select: SQL[] = [];
  const add = (expr: SQL, name: string) => {
    select.push(sql`${expr} as ${sql.raw(`c${outputs.length}`)}`);
    outputs.push(name);
  };
  const grouped = Boolean(q.groupBy?.length || q.aggregates?.length);
  if (grouped) {
    for (const g of q.groupBy ?? []) add(text(g), g);
    for (const a of q.aggregates ?? [{ fn: "count" as const }]) {
      if (a.fn === "count") add(sql`count(*)::float8`, "count");
      else {
        if (!a.column) throw new Error(`${a.fn} needs a column.`);
        add(sql`${sql.raw(a.fn)}(${numeric(a.column)})::float8`, `${a.fn}_${a.column}`);
      }
    }
  } else {
    for (const c of q.select?.length ? q.select : dataset.columns.map((c) => c.name)) {
      add(column(c).type === "number" ? numeric(c) : text(c), c);
    }
  }
  const orderIndex = q.orderBy ? outputs.indexOf(q.orderBy.column) : -1;
  const order =
    orderIndex >= 0
      ? sql.raw(`order by c${orderIndex} ${q.orderBy!.direction === "asc" ? "asc" : "desc"} nulls last`)
      : grouped
        ? sql``
        : sql`order by row_no`;
  const group =
    grouped && q.groupBy?.length ? sql.raw(`group by ${q.groupBy.map((_, i) => i + 1).join(", ")}`) : sql``;

  const found = await rows<Record<string, unknown>>(
    tx,
    sql`select ${sql.join(select, sql`, `)} from dataset_rows where ${sql.join(where, sql` and `)} ${group} ${order} limit ${limit}`,
  );
  return {
    dataset: dataset.name,
    totalRows: dataset.rowCount,
    columns: outputs,
    rows: found.map((r) => Object.fromEntries(outputs.map((name, i) => [name, r[`c${i}`]]))),
  };
}
