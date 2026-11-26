import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { rows, today, type Ctx } from "./context";

export type CatalogMachine = {
  id: string;
  name: string;
  type: string;
  ratedKw: number;
  plantId: string;
  plant: string;
  lineId: string | null;
  line: string | null;
};

export async function getCatalog(tx: Db, ctx: Ctx) {
  const plants = await rows<{ id: string; name: string; city: string }>(
    tx,
    sql`select id::text, name, city from plants order by name desc`,
  );
  const lines = await rows<{ id: string; name: string; plantId: string }>(
    tx,
    sql`select id::text, name, plant_id::text as "plantId" from lines order by name`,
  );
  const machines = await rows<CatalogMachine>(
    tx,
    sql`select m.id::text, m.name, m.type, m.rated_kw::float8 as "ratedKw", m.plant_id::text as "plantId",
          p.name as plant, m.line_id::text as "lineId", l.name as line
        from machines m join plants p on p.id = m.plant_id left join lines l on l.id = m.line_id
        order by m.name`,
  );
  const shifts = await rows<{ id: string; name: string; plantId: string }>(
    tx,
    sql`select id::text, name, plant_id::text as "plantId" from shifts order by name`,
  );
  const datasets = await rows<{ id: string; name: string; columns: unknown; rowCount: number }>(
    tx,
    sql`select id::text, name, columns, row_count as "rowCount" from datasets order by created_at desc limit 50`,
  );
  const [coverage] = await rows<Record<string, string | null>>(
    tx,
    sql`select (select min(day)::text from energy_daily) as energy_from, (select max(day)::text from energy_daily) as energy_to,
          (select min(day)::text from production_output) as production_from,
          (select max(day)::text from production_output) as production_to,
          (select min(ordered_on)::text from orders) as orders_from, (select max(ordered_on)::text from orders) as orders_to`,
  );
  return { today: today(ctx), plants, lines, machines, shifts, datasets, coverage };
}
export type Catalog = Awaited<ReturnType<typeof getCatalog>>;
