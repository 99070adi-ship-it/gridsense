import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { resolve, rows, type Ctx } from "./context";
import type { TimeRange } from "./timeRanges";

export const CRM_GROUPS = {
  customer: sql`c.name`,
  industry: sql`c.industry`,
  city: sql`c.city`,
  product: sql`o.product_code`,
  status: sql`o.status`,
  month: sql`to_char(o.ordered_on, 'YYYY-MM')`,
} as const;

export async function queryCrm(
  tx: Db,
  ctx: Ctx,
  q: {
    groupBy?: keyof typeof CRM_GROUPS;
    range?: TimeRange;
    customerId?: string;
    industry?: string;
    limit?: number;
  },
) {
  const range = q.range ? resolve(ctx, q.range) : null;
  const where = [sql`true`];
  if (range) where.push(sql`o.ordered_on between ${range.from} and ${range.to}`);
  if (q.customerId) where.push(sql`c.id = ${q.customerId}::uuid`);
  if (q.industry) where.push(sql`c.industry = ${q.industry}`);
  const key = q.groupBy ? CRM_GROUPS[q.groupBy] : sql`'All'`;
  const found = await rows<{
    key: string;
    orders: number;
    qty: number;
    revenueInr: number;
    customers: number;
  }>(
    tx,
    sql`select ${key} as key, count(*)::int as orders, sum(o.qty)::float8 as qty,
          sum(o.value_inr)::float8 as "revenueInr", count(distinct c.id)::int as customers
        from orders o join customers c on c.id = o.customer_id
        where ${sql.join(where, sql` and `)}
        group by 1 order by ${q.groupBy === "month" ? sql`1` : sql`4 desc`} limit ${q.limit ?? 200}`,
  );
  return { range, rows: found };
}

export async function customerDirectory(tx: Db) {
  return rows<{
    id: string;
    name: string;
    industry: string;
    city: string;
    owner: string;
    orders: number;
    revenueInr: number;
  }>(
    tx,
    sql`select c.id::text, c.name, c.industry, c.city, c.owner, count(o.id)::int as orders,
          coalesce(sum(o.value_inr), 0)::float8 as "revenueInr"
        from customers c left join orders o on o.customer_id = c.id
        group by c.id order by "revenueInr" desc`,
  );
}
