/**
 * Writes the demo org. Only ever deletes and recreates that one org (fixed id).
 * Runs as the database owner, not through withOrg.
 */
import { eq } from "drizzle-orm";
import { rollup, type Reading } from "../../src/lib/analytics/rollup";
import { addDays, todayIn, zonedParts, zonedToUtc } from "../../src/lib/analytics/timeRanges";
import { bulkInsert } from "../../src/lib/db/bulk";
import type { Db } from "../../src/lib/db/client";
import * as s from "../../src/lib/db/schema";
import { calcMonthlyBill, type Interval } from "../../src/lib/tariffs/calcBill";
import { LINES, MACHINES, ORG_ID, PLANTS, sampleTariff, seedId, SHIFTS, TIME_ZONE } from "./factory";
import {
  allDates,
  HISTORY_START,
  machineDay,
  production,
  RETROFIT_DATE,
  rngFor,
  spikeDates,
} from "./generate";

export type SeedOptions = { now?: Date; from?: string; log?: (message: string) => void };

export async function seed(
  db: Db,
  { now = new Date(), from = HISTORY_START, log = () => {} }: SeedOptions = {},
) {
  const today = todayIn(TIME_ZONE, now);
  const orgId = ORG_ID;
  const plantId = (k: string) => seedId(`plant:${k}`);
  const lineId = (k: string) => seedId(`line:${k}`);
  const machineId = (k: string) => seedId(`machine:${k}`);
  const shiftId = (plant: string, k: string) => seedId(`shift:${plant}:${k}`);

  await db.delete(s.organizations).where(eq(s.organizations.id, orgId));
  await db
    .insert(s.organizations)
    .values({ id: orgId, name: "Shakti Precision Components Pvt. Ltd.", timezone: TIME_ZONE });

  for (const [key, role] of [
    ["owner", "owner"],
    ["demo", "manager"],
  ] as const) {
    const id = seedId(`user:${key}`);
    const email = `${key}@shakti.example`;
    await db
      .insert(s.users)
      .values({ id, email, name: key === "demo" ? "Demo Manager" : "Demo Owner" })
      .onConflictDoNothing();
    await db.insert(s.memberships).values({ userId: id, orgId, role });
  }

  await db
    .insert(s.plants)
    .values(PLANTS.map((p) => ({ id: plantId(p.key), orgId, name: p.name, city: p.city, state: p.state })));
  await db
    .insert(s.lines)
    .values(LINES.map((l) => ({ id: lineId(l.key), orgId, plantId: plantId(l.plant), name: l.name })));
  await db.insert(s.machines).values(
    MACHINES.map((m, i) => ({
      id: machineId(m.key),
      orgId,
      plantId: plantId(m.plant),
      lineId: m.line ? lineId(m.line) : null,
      name: m.name,
      type: m.type,
      ratedKw: m.ratedKw,
      commissionedOn: "2022-04-01",
      meterId: `MTR-${String(i + 1).padStart(3, "0")}`,
    })),
  );
  await db.insert(s.shifts).values(
    PLANTS.flatMap((p) =>
      SHIFTS.map((x) => ({
        id: shiftId(p.key, x.key),
        orgId,
        plantId: plantId(p.key),
        name: x.name,
        startTime: x.start,
        endTime: x.end,
      })),
    ),
  );
  await db.insert(s.tariffs).values(
    PLANTS.map((p) => {
      const t = sampleTariff(p.contractKva);
      return {
        orgId,
        plantId: plantId(p.key),
        name: "Sample HT industrial tariff",
        validFrom: HISTORY_START,
        ...t,
      };
    }),
  );

  // Readings, rollups, production and bills, a month at a time to bound memory.
  const months = new Map<string, string[]>();
  for (const d of allDates(today, from)) months.set(d.slice(0, 7), [...(months.get(d.slice(0, 7)) ?? []), d]);

  for (const [month, dates] of months) {
    const productionRows: (typeof s.productionOutput.$inferInsert)[] = [];
    const eventRows: (typeof s.events.$inferInsert)[] = [];

    for (const plant of PLANTS) {
      const tariff = sampleTariff(plant.contractKva);
      const readings: Reading[] = [];
      for (const machine of MACHINES.filter((m) => m.plant === plant.key)) {
        for (const date of dates) {
          const day = machineDay(machine, date, today);
          for (const r of day.readings) if (r.ts.getTime() + 15 * 60_000 <= now.getTime()) readings.push(r);

          const dt = day.downtime;
          const dtStart = dt && zonedToUtc(date, dt.startMinute, TIME_ZONE);
          if (dt && dtStart && dtStart <= now) {
            eventRows.push({
              orgId,
              machineId: machineId(machine.key),
              ts: dtStart,
              kind: "downtime",
              durationMin: dt.durationMin,
              note: "Unplanned stop",
            });
          }
          if (date >= today) continue; // shifts still in progress are not logged
          const nextMorning = machineDay(machine, addDays(date, 1), today).runMinutes.cEarly;
          for (const shift of ["A", "B", "C"] as const) {
            const minutes = shift === "C" ? day.runMinutes.cLate + nextMorning : day.runMinutes[shift];
            const row = production(machine, date, shift, minutes);
            if (row && machine.line) {
              productionRows.push({
                orgId,
                lineId: lineId(machine.line),
                machineId: machineId(machine.key),
                day: date,
                shiftId: shiftId(plant.key, shift),
                productCode: row.productCode,
                unitsGood: row.unitsGood,
                unitsRejected: row.unitsRejected,
              });
            }
          }
        }
      }

      await bulkInsert(
        db,
        s.energyReadings,
        readings.map((r) => ({ orgId, ...r })),
      );
      const { hourly, daily } = rollup(readings, tariff, TIME_ZONE);
      await bulkInsert(
        db,
        s.energyHourly,
        hourly.map((h) => ({ orgId, ...h })),
      );
      await bulkInsert(
        db,
        s.energyDaily,
        daily.map((d) => ({ orgId, ...d })),
      );

      const periodEnd = addDays(addDays(`${month}-01`, 32).slice(0, 7) + "-01", -1);
      if (periodEnd < today && from <= `${month}-01`) {
        const intervals: Interval[] = readings.filter((r) =>
          zonedParts(r.ts, TIME_ZONE).date.startsWith(month),
        );
        const bill = calcMonthlyBill(intervals, tariff, TIME_ZONE);
        const noise = 0.98 + rngFor(`bill|${plant.key}|${month}`)() * 0.04;
        await db.insert(s.utilityBills).values({
          orgId,
          plantId: plantId(plant.key),
          periodStart: `${month}-01`,
          periodEnd,
          kwh: Math.round(bill.kwh * noise),
          maxDemandKva: Math.round(bill.maxDemandKva),
          amountInr: Math.round(bill.total * noise),
        });
      }
    }
    await bulkInsert(db, s.productionOutput, productionRows);
    await bulkInsert(db, s.events, eventRows);
    log(`  ${month} done`);
  }

  if (RETROFIT_DATE <= today && RETROFIT_DATE >= from) {
    await db.insert(s.events).values(
      MACHINES.filter((m) => m.line === "l2").map((m) => ({
        orgId,
        machineId: machineId(m.key),
        ts: zonedToUtc(RETROFIT_DATE, 600, TIME_ZONE),
        kind: "maintenance" as const,
        durationMin: 240,
        note: "LED + VFD retrofit",
      })),
    );
  }

  const [, lastSpike] = spikeDates(today);
  let lastSunday = addDays(today, -1);
  while (new Date(`${lastSunday}T00:00:00Z`).getUTCDay() !== 0) lastSunday = addDays(lastSunday, -1);
  await db.insert(s.alerts).values([
    {
      orgId,
      machineId: machineId("comp3"),
      ts: zonedToUtc(lastSunday, 720, TIME_ZONE),
      severity: "warning",
      rule: "idle_outside_shift",
      message: "Compressor 3 ran idle through Sunday.",
    },
    {
      orgId,
      machineId: machineId("cnc7"),
      ts: zonedToUtc(addDays(today, -1), 600, TIME_ZONE),
      severity: "warning",
      rule: "power_vs_baseline",
      message: "CNC-07 is drawing more power than its baseline at the same output.",
    },
    {
      orgId,
      machineId: null,
      ts: zonedToUtc(lastSpike, 840, TIME_ZONE),
      severity: "critical",
      rule: "demand_near_contract",
      message: "Pune maximum demand approached or exceeded contract demand.",
    },
  ]);

  await seedCrm(db, orgId, today);
}

async function seedCrm(db: Db, orgId: string, today: string) {
  const rnd = rngFor("crm");
  const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];
  const prefixes = [
    "Apex",
    "Vertex",
    "Nimbus",
    "Orion",
    "Sahyadri",
    "Kaveri",
    "Zenith",
    "Deccan",
    "Konark",
    "Meridian",
  ];
  const suffixes = [
    ["Auto Components", "Automotive"],
    ["Appliances", "Appliance"],
    ["Electricals", "Electrical"],
    ["Mobility", "Automotive"],
  ] as const;
  const customers = Array.from({ length: 40 }, (_, i) => {
    const [suffix, industry] = suffixes[Math.floor(i / 10)];
    return {
      id: seedId(`customer:${i}`),
      orgId,
      externalId: `C-${1001 + i}`,
      source: "csv",
      name: `${prefixes[i % 10]} ${suffix}`,
      industry,
      city: pick(["Pune", "Chennai", "Bengaluru", "Aurangabad", "Coimbatore", "Nashik"]),
      owner: pick(["Sales desk A", "Sales desk B", "Sales desk C"]),
    };
  });
  await db.insert(s.customers).values(customers);

  const products = [...new Set(MACHINES.flatMap((m) => (m.product ? [m.product] : [])))];
  const orders = Array.from({ length: 600 }, (_, i) => {
    const orderedOn = addDays(
      HISTORY_START,
      Math.floor((i / 600) * ((Date.parse(today) - Date.parse(HISTORY_START)) / 86_400_000)),
    );
    const qty = 500 + Math.floor(rnd() * 40) * 250;
    const delivered = addDays(orderedOn, 10 + Math.floor(rnd() * 25));
    return {
      orgId,
      customerId: pick(customers).id,
      externalId: `SO-${24000 + i}`,
      productCode: pick(products),
      qty,
      valueInr: qty * (40 + Math.floor(rnd() * 160)),
      orderedOn,
      status: delivered < today ? "delivered" : "open",
      deliveredOn: delivered < today ? delivered : null,
    };
  });
  await bulkInsert(db, s.orders, orders);
}
