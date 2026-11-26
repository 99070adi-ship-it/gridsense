/** Validate a dataset's rows against a mapping and write them into the real table. All or nothing. */
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getCatalog } from "@/lib/analytics/catalog";
import { inList, rows, type Ctx } from "@/lib/analytics/context";
import { rollupRange } from "@/lib/analytics/rollupService";
import { zonedParts, zonedToUtc } from "@/lib/analytics/timeRanges";
import { bulkInsert } from "@/lib/db/bulk";
import type { Db } from "@/lib/db/client";
import * as s from "@/lib/db/schema";
import { TARGETS, type Mapping, type TargetKey } from "./mapColumns";
import { toDateTime, toNumber } from "./validate";

export class ImportError extends Error {}

const text = z.string().trim().min(1).max(200);
const optionalText = z.preprocess(
  (v) => (v === null || v === "" ? undefined : v),
  z.coerce.string().max(200).optional(),
);
const num = z.preprocess((v) => toNumber(v), z.number());
const amount = z.preprocess((v) => toNumber(v), z.number().min(0));
const optionalNum = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? undefined : toNumber(v)),
  z.number().min(0).optional(),
);
const count = z.preprocess((v) => toNumber(v), z.number().int().min(0).max(100_000_000));
const when = z.preprocess(
  (v) => toDateTime(v),
  z.object(
    { date: z.string(), minutes: z.number(), instant: z.date().optional() },
    { message: "not a date" },
  ),
);
const optionalWhen = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? undefined : toDateTime(v)),
  z.object({ date: z.string() }).optional(),
);

const SCHEMAS = {
  energy_readings: z.object({
    machine: z.coerce.string().pipe(text),
    ts: when,
    kwh: amount,
    kw_avg: optionalNum,
    kw_max: optionalNum,
    kva_max: optionalNum,
    power_factor: z.preprocess(
      (v) => (v === null || v === undefined || v === "" ? undefined : toNumber(v)),
      z.number().min(0).max(1).optional(),
    ),
    state: z.preprocess(
      (v) => (typeof v === "string" && v ? v.toLowerCase().trim() : undefined),
      z.enum(s.MACHINE_STATES).optional(),
    ),
  }),
  production_output: z.object({
    day: when,
    line: text,
    product_code: z.coerce.string().pipe(text),
    units_good: count,
    units_rejected: count.optional().catch(0),
    shift: optionalText,
    machine: optionalText,
  }),
  utility_bills: z.object({
    plant: text,
    period_start: when,
    period_end: when,
    kwh: amount,
    max_demand_kva: amount,
    amount_inr: num,
  }),
  customers: z.object({
    external_id: z.coerce.string().pipe(text),
    name: text,
    industry: optionalText,
    city: optionalText,
    owner: optionalText,
  }),
  orders: z.object({
    external_id: z.coerce.string().pipe(text),
    customer: z.coerce.string().pipe(text),
    product_code: z.coerce.string().pipe(text),
    qty: count,
    value_inr: amount,
    ordered_on: when,
    status: optionalText,
    delivered_on: optionalWhen,
  }),
};

function lookup<T>(list: T[], keys: (item: T) => (string | null | undefined)[]) {
  const map = new Map<string, T>();
  for (const item of list) for (const key of keys(item)) if (key) map.set(key.trim().toLowerCase(), item);
  return (value: string, row: number, kind: string): T => {
    const found = map.get(value.trim().toLowerCase());
    if (!found) throw new ImportError(`Row ${row}: unknown ${kind} "${value.slice(0, 60)}".`);
    return found;
  };
}

export async function importDataset(
  tx: Db,
  ctx: Ctx,
  datasetId: string,
  target: TargetKey,
  mapping: Mapping,
) {
  const [dataset] = await tx.select().from(s.datasets).where(eq(s.datasets.id, datasetId)).for("update");
  if (!dataset) throw new ImportError("No such dataset.");
  if (dataset.mappedTo) throw new ImportError("This file has already been imported.");
  if (dataset.kind !== "table") throw new ImportError("Documents cannot be imported into tables.");

  const missing = TARGETS[target].fields.filter((f) => f.required && !mapping[f.key]);
  if (missing.length)
    throw new ImportError(`Choose a column for: ${missing.map((f) => f.label).join(", ")}.`);
  const known = new Set(dataset.columns.map((c) => c.name));
  if (Object.values(mapping).some((c) => c && !known.has(c)))
    throw new ImportError("Unknown column in mapping.");

  const raw = await tx
    .select()
    .from(s.datasetRows)
    .where(eq(s.datasetRows.datasetId, datasetId))
    .orderBy(s.datasetRows.rowNo);
  const errors: string[] = [];
  function validate<T>(schema: z.ZodType<T>) {
    return raw.flatMap((r) => {
      const data = r.data as Record<string, unknown>;
      const picked = Object.fromEntries(
        TARGETS[target].fields.map((f) => [f.key, mapping[f.key] ? data[mapping[f.key]] : undefined]),
      );
      const out = schema.safeParse(picked);
      if (out.success) return [{ row: r.rowNo, v: out.data }];
      if (errors.length < 5)
        errors.push(
          `Row ${r.rowNo}: ${out.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
        );
      return [];
    });
  }
  const check = () => {
    if (errors.length)
      throw new ImportError(`Some rows are invalid, so nothing was imported. ${errors.join(" · ")}`);
  };
  const orgId = ctx.orgId;
  const catalog = await getCatalog(tx, ctx);
  const meters = await rows<{ id: string; meter: string | null }>(
    tx,
    sql`select id::text, meter_id as meter from machines`,
  );
  const machineOf = lookup(catalog.machines, (m) => [m.name, m.id, meters.find((x) => x.id === m.id)?.meter]);
  let imported = 0;

  if (target === "energy_readings") {
    const valid = validate(SCHEMAS.energy_readings);
    check();
    const values = new Map<string, typeof s.energyReadings.$inferInsert & { ts: Date }>();
    for (const { row, v } of valid) {
      const machine = machineOf(v.machine, row, "machine or meter");
      const ts = v.ts.instant ?? zonedToUtc(v.ts.date, v.ts.minutes, ctx.timezone);
      values.set(`${machine.id}|${ts.getTime()}`, {
        orgId,
        machineId: machine.id,
        ts,
        kwh: v.kwh,
        kwAvg: v.kw_avg,
        kwMax: v.kw_max ?? v.kw_avg,
        kvaMax:
          v.kva_max ??
          ((v.kw_max ?? v.kw_avg) !== undefined
            ? (v.kw_max ?? v.kw_avg)! / (v.power_factor || 0.95)
            : undefined),
        powerFactor: v.power_factor,
        state: v.state ?? (v.kwh > 0 ? "running" : "off"),
      });
    }
    const list = [...values.values()];
    await bulkInsert(
      tx,
      s.energyReadings,
      list,
      sql`on conflict (machine_id, ts) do update set kwh = excluded.kwh, kw_avg = excluded.kw_avg,
      kw_max = excluded.kw_max, kva_max = excluded.kva_max, power_factor = excluded.power_factor, state = excluded.state`,
    );
    const days = list.map((r) => zonedParts(r.ts, ctx.timezone).date).sort();
    if (days.length) {
      if ((Date.parse(days.at(-1)!) - Date.parse(days[0])) / 86_400_000 > 400)
        throw new ImportError("Import at most 400 days of readings at a time.");
      await rollupRange(tx, ctx, { from: days[0], to: days.at(-1)! }, [
        ...new Set(list.map((r) => r.machineId)),
      ]);
    }
    imported = list.length;
  } else if (target === "production_output") {
    const valid = validate(SCHEMAS.production_output);
    check();
    const lineOf = lookup(catalog.lines, (l) => [l.name, l.id, l.name.split("–")[0]]);
    const list = valid.map(({ row, v }) => {
      const line = lineOf(v.line, row, "line");
      const shift = v.shift
        ? catalog.shifts.find(
            (x) => x.plantId === line.plantId && x.name.toLowerCase().endsWith(v.shift!.toLowerCase()),
          )
        : undefined;
      return {
        orgId,
        lineId: line.id,
        machineId: v.machine ? machineOf(v.machine, row, "machine").id : null,
        day: v.day.date,
        shiftId: shift?.id ?? null,
        productCode: v.product_code,
        unitsGood: v.units_good,
        unitsRejected: v.units_rejected ?? 0,
      };
    });
    await bulkInsert(tx, s.productionOutput, list);
    imported = list.length;
  } else if (target === "utility_bills") {
    const valid = validate(SCHEMAS.utility_bills);
    check();
    const plantOf = lookup(catalog.plants, (p) => [p.name, p.id, p.city]);
    const list = valid.map(({ row, v }) => ({
      orgId,
      plantId: plantOf(v.plant, row, "plant").id,
      periodStart: v.period_start.date,
      periodEnd: v.period_end.date,
      kwh: v.kwh,
      maxDemandKva: v.max_demand_kva,
      amountInr: v.amount_inr,
      blobUrl: dataset.blobUrl,
    }));
    await bulkInsert(tx, s.utilityBills, list);
    imported = list.length;
  } else if (target === "customers") {
    const valid = validate(SCHEMAS.customers);
    check();
    const list = [
      ...new Map(
        valid.map(({ v }) => [
          v.external_id,
          {
            orgId,
            externalId: v.external_id,
            source: "csv",
            name: v.name,
            industry: v.industry,
            city: v.city,
            owner: v.owner,
          },
        ]),
      ).values(),
    ];
    await bulkInsert(
      tx,
      s.customers,
      list,
      sql`on conflict (org_id, source, external_id) do update set name = excluded.name,
      industry = excluded.industry, city = excluded.city, owner = excluded.owner`,
    );
    imported = list.length;
  } else {
    const valid = validate(SCHEMAS.orders);
    check();
    const customers = await rows<{ id: string; name: string; ext: string }>(
      tx,
      sql`select id::text, name, external_id as ext from customers`,
    );
    const customerOf = lookup(customers, (c) => [c.ext, c.name]);
    const list = [
      ...new Map(
        valid.map(({ row, v }) => [
          v.external_id,
          {
            orgId,
            customerId: customerOf(v.customer, row, "customer").id,
            externalId: v.external_id,
            productCode: v.product_code,
            qty: v.qty,
            valueInr: v.value_inr,
            status: v.status ?? "open",
            orderedOn: v.ordered_on.date,
            deliveredOn: v.delivered_on?.date ?? null,
          },
        ]),
      ).values(),
    ];
    if (list.length)
      await tx.execute(sql`delete from orders where external_id in ${inList(list.map((o) => o.externalId))}`);
    await bulkInsert(tx, s.orders, list);
    imported = list.length;
  }

  await tx.update(s.datasets).set({ mappedTo: target }).where(eq(s.datasets.id, datasetId));
  return imported;
}
