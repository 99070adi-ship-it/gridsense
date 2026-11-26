/** §8.4 rules. An open alert for the same machine and rule is not raised twice. */
import { sql } from "drizzle-orm";
import { demandPeaks, lowPowerFactor, powerVsBaseline } from "@/lib/analytics/anomalies";
import { rows, today, type Ctx } from "@/lib/analytics/context";
import { addDays, zonedToUtc } from "@/lib/analytics/timeRanges";
import type { Db } from "@/lib/db/client";
import * as s from "@/lib/db/schema";

export const THRESHOLDS = { idleHoursOffDay: 6, baselinePct: 15, demandShare: 0.9, minRunMinutes: 120 };

type Found = { machineId: string | null; rule: string; severity: "warning" | "critical"; message: string };

export async function evaluateAlerts(tx: Db, ctx: Ctx) {
  const yesterday = addDays(today(ctx), -1);
  const week = { from: addDays(yesterday, -6), to: yesterday };
  const found: Found[] = [];

  // Idle through a day with no shifts (Sunday).
  const idle = await rows<{ id: string; name: string; hours: number; day: string }>(
    tx,
    sql`select m.id::text, m.name, (d.idle_min / 60.0)::float8 as hours, d.day::text from energy_daily d join machines m on m.id = d.machine_id
        where d.day between ${week.from} and ${week.to} and extract(dow from d.day) = 0 and d.idle_min > ${THRESHOLDS.idleHoursOffDay * 60}`,
  );
  for (const r of idle) {
    found.push({
      machineId: r.id,
      rule: "idle_outside_shift",
      severity: "warning",
      message: `${r.name} sat idle for ${Math.round(r.hours)} hours on Sunday ${r.day}.`,
    });
  }

  for (const r of await powerVsBaseline(tx, ctx, week)) {
    if (r.deviationPct <= THRESHOLDS.baselinePct) continue;
    found.push({
      machineId: r.machineId,
      rule: "power_vs_baseline",
      severity: "warning",
      message: `${r.machine} is using ${Math.round(r.deviationPct)}% more ${r.basis} than its baseline.`,
    });
  }

  for (const p of await demandPeaks(tx, ctx, week, undefined, 10)) {
    if (!p.contractKva || p.kva < THRESHOLDS.demandShare * p.contractKva) continue;
    found.push({
      machineId: null,
      rule: "demand_near_contract",
      severity: p.kva > p.contractKva ? "critical" : "warning",
      message: `${p.plant} demand reached ${Math.round(p.kva)} kVA of ${Math.round(p.contractKva)} kVA contract on ${p.localTime}.`,
    });
    break; // the highest one is enough
  }

  for (const r of await lowPowerFactor(tx, ctx, week)) {
    found.push({
      machineId: r.machineId,
      rule: "low_power_factor",
      severity: "warning",
      message: `${r.machine} averaged a power factor of ${r.powerFactor.toFixed(2)} this week.`,
    });
  }

  // Only machines that have ever logged output can be "missing" it.
  const silent = await rows<{ id: string; name: string }>(
    tx,
    sql`select m.id::text, m.name from energy_daily d join machines m on m.id = d.machine_id
        where d.day = ${yesterday} and d.run_min >= ${THRESHOLDS.minRunMinutes} and extract(dow from d.day) <> 0
          and exists (select 1 from production_output p where p.machine_id = m.id)
          and not exists (select 1 from production_output p where p.machine_id = m.id and p.day = ${yesterday})`,
  );
  for (const r of silent) {
    found.push({
      machineId: r.id,
      rule: "running_without_output",
      severity: "warning",
      message: `${r.name} ran on ${yesterday} but no production was logged.`,
    });
  }

  const open = await rows<{ key: string }>(
    tx,
    sql`select coalesce(machine_id::text, '') || ':' || rule as key from alerts where resolved_at is null`,
  );
  const seen = new Set(open.map((o) => o.key));
  const fresh = found.filter((f) => {
    const key = `${f.machineId ?? ""}:${f.rule}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (fresh.length) {
    const ts = ctx.now ?? zonedToUtc(today(ctx), 0, ctx.timezone);
    await tx.insert(s.alerts).values(fresh.map((f) => ({ orgId: ctx.orgId, ts, ...f })));
  }
  return fresh.length;
}
