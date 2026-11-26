import Link from "next/link";
import { FilterBar } from "@/components/app/FilterBar";
import { Card, PageHeader } from "@/components/app/ui";
import { ChartRenderer } from "@/components/charts/ChartRenderer";
import { ActionPills } from "@/components/motion/ActionPills";
import { PassCard } from "@/components/motion/PassCard";
import { demandPeaks } from "@/lib/analytics/anomalies";
import { getCatalog } from "@/lib/analytics/catalog";
import { instants, rows } from "@/lib/analytics/context";
import { costBreakdown, loadTariffs, simulateSavings, type Scenario } from "@/lib/analytics/cost";
import { pageData } from "@/lib/analytics/server";
import { todayIn } from "@/lib/analytics/timeRanges";
import { one, parseFilters, uuidParam, type SearchParams } from "@/lib/filters";
import { format } from "@/lib/format";
import { inWindow } from "@/lib/tariffs/calcBill";
import { sql } from "drizzle-orm";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const field = "rounded-xl border border-ink/20 bg-white px-2 py-1.5 text-sm w-full";

export default async function Costs({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const { data } = await pageData(async (tx, ctx) => {
    const f = parseFilters(params, ctx.timezone);
    const catalog = await getCatalog(tx, ctx);
    const plantFilter = { plantIds: f.filters.plantIds };
    const bill = await costBreakdown(tx, ctx, { range: f.current, filters: plantFilter });
    const tariffs = await loadTariffs(tx);
    const plantId = f.plantId ?? catalog.plants[0]?.id;
    const { start, end } = instants(ctx, f.current);

    const profile = await rows<{ hod: number; kw: number }>(
      tx,
      sql`select extract(hour from t.hour at time zone ${ctx.timezone})::int as hod, avg(t.kwh)::float8 as kw from (
            select h.hour, sum(h.kwh) as kwh from energy_hourly h join machines m on m.id = h.machine_id
            where m.plant_id = ${plantId}::uuid and h.hour >= ${start}::timestamptz and h.hour < ${end}::timestamptz group by 1) t
          group by 1 order by 1`,
    );
    const peaks = await demandPeaks(tx, ctx, f.current, plantFilter, 5);
    const day = DATE.test(one(params.day) ?? "") ? one(params.day)! : null;
    const curve = day
      ? await rows<{ t: string; kva: number }>(
          tx,
          sql`select to_char(r.ts at time zone ${ctx.timezone}, 'HH24:MI') as t, sum(r.kva_max)::float8 as kva
              from energy_readings r join machines m on m.id = r.machine_id
              where m.plant_id = ${plantId}::uuid and r.ts >= ${instants(ctx, { from: day, to: day }).start}::timestamptz
                and r.ts < ${instants(ctx, { from: day, to: day }).end}::timestamptz
              group by r.ts order by r.ts`,
        )
      : [];

    // What-if, driven by the form below. Nothing is written or controlled.
    const machineId = uuidParam(params.sim);
    const [fromA, fromB, toA, toB] = ["fa", "fb", "ta", "tb"].map((k) => one(params[k]) ?? "");
    let sim: Awaited<ReturnType<typeof simulateSavings>> | null = null;
    let simError: string | null = null;
    if (machineId && [fromA, fromB, toA, toB].every((t) => TIME.test(t))) {
      const scenario: Scenario = {
        type: "shift_load",
        machineIds: [machineId],
        fromWindow: { from: fromA, to: fromB },
        toWindow: { from: toA, to: toB },
      };
      try {
        sim = await simulateSavings(tx, ctx, { scenario, range: { preset: "last_month" } });
      } catch (error) {
        simError =
          error instanceof Error && !error.message.startsWith("Failed query")
            ? error.message
            : "That simulation could not run.";
      }
    }
    return {
      f,
      catalog,
      bill,
      tariffs,
      plantId,
      profile,
      peaks,
      day,
      curve,
      sim,
      simError,
      today: todayIn(ctx.timezone),
    };
  });
  const { f, catalog, bill, tariffs, plantId, profile, peaks, day, curve, sim, simError } = data;
  const tariff = tariffs.get(plantId);
  const maxKw = Math.max(...profile.map((p) => p.kw), 1);
  const query = (extra: Record<string, string>) =>
    `/costs?${new URLSearchParams({ ...(params as Record<string, string>), ...extra })}`;
  const multiplier = (hour: number) => tariff?.todSlabs.find((s) => inWindow(hour * 60, s))?.multiplier ?? 1;

  const plants = [...new Set(bill.lines.map((l) => l.plantId))].map((id) => {
    const lines = bill.lines.filter((l) => l.plantId === id);
    const add = (
      k: "energyCharge" | "todAdjustment" | "demandCharge" | "fixedCharge" | "pfAdjustment" | "total" | "kwh",
    ) => lines.reduce((a, l) => a + l[k], 0);
    return { id, name: lines[0].plant, lines, add, maxKva: Math.max(...lines.map((l) => l.maxDemandKva)) };
  });

  return (
    <>
      <PageHeader title="Costs" note={`${f.current.from} to ${f.current.to} · sample tariff`}>
        <FilterBar plants={catalog.plants} compare={false} />
      </PageHeader>

      <div className="grid gap-3 lg:grid-cols-2">
        {plants.map((p) => (
          <div key={p.id} className="space-y-2">
            <PassCard
              variant="insight"
              id="Bill pass"
              title={p.name}
              figure={format(p.add("total"), "inr")}
              figureLabel={`${format(p.add("kwh"), "energy")} · max demand ${format(p.maxKva, "kva")}`}
              facts={[
                { label: "Energy charge", value: format(p.add("energyCharge"), "inr") },
                { label: "Time-of-day", value: format(p.add("todAdjustment"), "inr") },
                { label: "Demand charge", value: format(p.add("demandCharge"), "inr") },
                { label: "Fixed", value: format(p.add("fixedCharge"), "inr") },
                { label: "Power factor", value: format(p.add("pfAdjustment"), "inr") },
                { label: "Contract demand", value: format(tariffs.get(p.id)?.contractDemandKva, "kva") },
              ]}
            />
            <ActionPills
              actions={[
                { kind: "primary", label: "Simulate shifting load", href: "#simulator" },
                {
                  kind: "ask-ai",
                  label: "Ask AI",
                  prompt: `Break down the ${p.name} bill for ${f.current.from} to ${f.current.to}.`,
                },
              ]}
            />
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs opacity-60">
        {bill.notes.join(" ")} Machine-level demand charge is allocated by each machine&apos;s share of kVA at
        the monthly peak interval.
      </p>

      <Card className="mt-3">
        <h3 className="font-heading font-bold">
          24-hour time-of-day band, {catalog.plants.find((p) => p.id === plantId)?.name}
        </h3>
        <p className="text-ink/60 text-xs">
          Average load by hour. Orange zones cost more, green zones cost less.
        </p>
        <div
          className="mt-3 flex h-44 items-end gap-0.5"
          role="img"
          aria-label="Average load by hour with tariff zones"
        >
          {Array.from({ length: 24 }, (_, h) => {
            const kw = profile.find((p) => p.hod === h)?.kw ?? 0;
            const m = multiplier(h);
            return (
              <div
                key={h}
                title={`${h}:00 · ${format(kw, "kw")} · ×${m}`}
                className={`relative flex h-full flex-1 items-end rounded-sm ${m > 1 ? "bg-signal/25" : m < 1 ? "bg-good/20" : "bg-ink/5"}`}
              >
                <div className="bg-ink w-full rounded-sm" style={{ height: `${(kw / maxKw) * 100}%` }} />
              </div>
            );
          })}
        </div>
        <div className="text-ink/60 mt-1 flex justify-between text-xs">
          <span>00:00</span>
          <span>12:00</span>
          <span>23:00</span>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card>
          <h3 className="font-heading font-bold">Demand peaks</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {peaks.map((p) => (
              <li key={p.ts + p.plantId}>
                <Link
                  className="block underline-offset-4 hover:underline"
                  href={query({ day: p.localTime.slice(0, 10), plant: p.plantId })}
                  scroll={false}
                >
                  <strong>{format(p.kva, "kva")}</strong> · {p.localTime} · {p.plant} (
                  {format((p.kva / p.contractKva) * 100, "number")}% of contract)
                </Link>
                <span className="text-ink/60 block text-xs">
                  {p.contributors.map((c) => `${c.machine} ${format(c.kva, "kva")}`).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {day && (
            <div className="mt-3">
              <ChartRenderer
                height={220}
                spec={{
                  type: "area",
                  title: `Demand curve on ${day}`,
                  x: { key: "t" },
                  y: { unit: "kVA" },
                  series: [{ name: "kVA", key: "kva" }],
                  data: curve,
                }}
              />
            </div>
          )}
        </Card>

        <Card>
          <h3 id="simulator" className="font-heading font-bold">
            What if we shift a load?
          </h3>
          <p className="text-ink/60 text-xs">
            Uses last month&apos;s readings. This is an estimate only; nothing is switched.
          </p>
          <form action="/costs" className="mt-3 grid grid-cols-2 gap-2 text-sm">
            {f.plantId && <input type="hidden" name="plant" value={f.plantId} />}
            <label className="col-span-2">
              Machine
              <select
                name="sim"
                className={field}
                defaultValue={one(params.sim) ?? catalog.machines.find((m) => m.type === "furnace")?.id}
              >
                {catalog.machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            {(
              [
                ["fa", "Move load from", "18:00"],
                ["fb", "until", "22:00"],
                ["ta", "to run from", "22:00"],
                ["tb", "until", "02:00"],
              ] as const
            ).map(([name, label, fallback]) => (
              <label key={name}>
                {label}
                <input
                  type="time"
                  name={name}
                  required
                  defaultValue={one(params[name]) ?? fallback}
                  className={field}
                />
              </label>
            ))}
            <button className="bg-signal col-span-2 rounded-full py-2 font-semibold">Estimate saving</button>
          </form>
          {simError && (
            <p role="alert" className="text-fault mt-2 text-sm">
              {simError}
            </p>
          )}
          {sim && (
            <div className="bg-ink/5 mt-3 rounded-2xl p-3 text-sm">
              <p className="font-heading text-signal text-3xl font-bold">
                {format(sim.monthlySavingInr, "inr")}
              </p>
              <p>
                estimated saving per month, from {format(sim.savingInr, "inr")} over {sim.range.from} to{" "}
                {sim.range.to}
              </p>
              <ul className="text-ink/60 mt-1 list-disc pl-4 text-xs">
                {sim.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
