import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { now, rows, today, type Ctx } from "./context";
import type { MachineState } from "@/lib/db/schema";

export type Snapshot = {
  id: string;
  name: string;
  type: string;
  ratedKw: number;
  plantId: string;
  plant: string;
  lineId: string | null;
  line: string | null;
  layout: { x: number; z: number; rot: number } | null;
  kwNow: number;
  state: MachineState;
  asOf: string | null;
  day: string | null;
  kwhToday: number;
  costToday: number;
  kwhLastYear: number | null;
};

/**
 * Latest reading, and the latest complete day (today is still filling up, so it cannot
 * be compared with a full day last year). `asOf` shows when the data is stale.
 */
export async function machineSnapshots(tx: Db, ctx: Ctx) {
  const at = now(ctx).toISOString();
  const todayDate = today(ctx);
  return rows<Snapshot>(
    tx,
    sql`select m.id::text, m.name, m.type, m.rated_kw::float8 as "ratedKw", m.plant_id::text as "plantId", p.name as plant,
          m.line_id::text as "lineId", l.name as line, m.layout,
          coalesce(r.kw_avg, 0)::float8 as "kwNow", coalesce(r.state, 'off') as state,
          to_char(r.ts at time zone ${ctx.timezone}, 'DD Mon HH24:MI') as "asOf", d.day::text as day,
          coalesce(d.kwh, 0)::float8 as "kwhToday", coalesce(d.cost_inr, 0)::float8 as "costToday", y.kwh::float8 as "kwhLastYear"
        from machines m
        join plants p on p.id = m.plant_id
        left join lines l on l.id = m.line_id
        left join lateral (select ts, kw_avg, state from energy_readings r where r.machine_id = m.id and r.ts <= ${at}::timestamptz order by ts desc limit 1) r on true
        left join lateral (select day, kwh, cost_inr from energy_daily d where d.machine_id = m.id and d.day < ${todayDate} order by day desc limit 1) d on true
        left join energy_daily y on y.machine_id = m.id and y.day = (d.day - interval '1 year')::date
        order by m.name`,
  );
}
