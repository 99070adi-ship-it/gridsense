/** After a tariff change, recompute daily energy cost from the hourly rollups (set-based). */
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import type { TodSlab } from "./calcBill";

export async function recostPlant(tx: Db, plantId: string, rate: number, slabs: TodSlab[], timeZone: string) {
  const hour = (t: string) => Number(t.slice(0, 2));
  const cases = slabs.map((s) => {
    const [from, to] = [hour(s.from), hour(s.to)];
    return from < to
      ? sql`when extract(hour from h.hour at time zone ${timeZone}) >= ${from} and extract(hour from h.hour at time zone ${timeZone}) < ${to} then ${s.multiplier}::float8`
      : sql`when extract(hour from h.hour at time zone ${timeZone}) >= ${from} or extract(hour from h.hour at time zone ${timeZone}) < ${to} then ${s.multiplier}::float8`;
  });
  const multiplier = cases.length ? sql`case ${sql.join(cases, sql` `)} else 1 end` : sql`1`;
  await tx.execute(sql`
    update energy_daily d set cost_inr = c.cost from (
      select h.machine_id, (h.hour at time zone ${timeZone})::date as day, sum(h.kwh * ${rate}::float8 * ${multiplier}) as cost
      from energy_hourly h join machines m on m.id = h.machine_id where m.plant_id = ${plantId}::uuid group by 1, 2) c
    where d.machine_id = c.machine_id and d.day = c.day`);
}
