import { sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { FilterBar } from "@/components/app/FilterBar";
import { Card } from "@/components/app/ui";
import { ChartRenderer } from "@/components/charts/ChartRenderer";
import { StateTimeline } from "@/components/charts/StateTimeline";
import { ActionPills } from "@/components/motion/ActionPills";
import { ChapterCard } from "@/components/motion/ChapterCard";
import { PassCard } from "@/components/motion/PassCard";
import { TravelNav } from "@/components/motion/TravelNav";
import { STATE_LABEL, stateTone } from "@/components/twin/layout";
import { baselineFor, powerVsBaseline } from "@/lib/analytics/anomalies";
import { getCatalog } from "@/lib/analytics/catalog";
import { delta } from "@/lib/analytics/comparePeriods";
import { instants, rows } from "@/lib/analytics/context";
import { queryMetrics } from "@/lib/analytics/queryBuilder";
import { pageData } from "@/lib/analytics/server";
import { machineSnapshots } from "@/lib/analytics/snapshots";
import { addDays } from "@/lib/analytics/timeRanges";
import { parseFilters, uuidParam, yearAgo, type SearchParams } from "@/lib/filters";
import { format } from "@/lib/format";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default async function MachinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const id = uuidParam((await params).id);
  if (!id) notFound();
  const query = await searchParams;

  const { data } = await pageData(async (tx, ctx) => {
    const catalog = await getCatalog(tx, ctx);
    const index = catalog.machines.findIndex((m) => m.id === id);
    if (index < 0) return null;
    const f = parseFilters(query, ctx.timezone);
    const filters = { machineIds: [id] };
    const snapshot = (await machineSnapshots(tx, ctx)).find((s) => s.id === id)!;
    const today =
      (
        await queryMetrics(tx, ctx, {
          metrics: ["kwh", "cost_inr", "kwh_per_unit", "idle_share", "run_hours", "idle_hours"],
          range: f.current,
          filters,
        })
      ).rows[0]?.values ?? {};
    const lastYear =
      (await queryMetrics(tx, ctx, { metrics: ["kwh"], range: yearAgo(f.current), filters })).rows[0]
        ?.values ?? {};

    // kW timeline: raw intervals for up to the last 7 days of the range.
    const from = addDays(f.current.to, -6) > f.current.from ? addDays(f.current.to, -6) : f.current.from;
    const { start, end } = instants(ctx, { from, to: f.current.to });
    const timeline = await rows<{ t: string; kw: number; state: string }>(
      tx,
      sql`select to_char(ts at time zone ${ctx.timezone}, 'DD Mon HH24:MI') as t, kw_avg::float8 as kw, state
          from energy_readings where machine_id = ${id}::uuid and ts >= ${start}::timestamptz and ts < ${end}::timestamptz order by ts`,
    );
    const heatFrom = addDays(f.current.to, -55);
    const heat = await rows<{ dow: number; hod: number; kwh: number }>(
      tx,
      sql`select extract(isodow from hour at time zone ${ctx.timezone})::int as dow,
            extract(hour from hour at time zone ${ctx.timezone})::int as hod, avg(kwh)::float8 as kwh
          from energy_hourly where machine_id = ${id}::uuid and hour >= ${instants(ctx, { from: heatFrom, to: f.current.to }).start}::timestamptz
          group by 1, 2 order by 1, 2`,
    );
    const trendRange = { from: addDays(f.current.to, -119), to: f.current.to };
    const trend = await queryMetrics(tx, ctx, {
      metrics: ["kwh", "units_good", "kwh_per_unit"],
      range: trendRange,
      filters,
      grain: "week",
    });
    const drift = (await powerVsBaseline(tx, ctx, f.current, filters))[0];
    const events = await rows<{ at: string; kind: string; note: string; duration: number | null }>(
      tx,
      sql`select to_char(ts at time zone ${ctx.timezone}, 'DD Mon YYYY HH24:MI') as at, kind, note, duration_min as duration
          from events where machine_id = ${id}::uuid order by ts desc limit 8`,
    );
    const alerts = await rows<{ id: string; message: string; open: boolean }>(
      tx,
      sql`select id::text, message, resolved_at is null as open from alerts where machine_id = ${id}::uuid order by ts desc limit 5`,
    );
    return {
      f,
      catalog,
      index,
      snapshot,
      today,
      lastYear,
      timeline,
      heat,
      trend,
      drift,
      events,
      alerts,
      from,
    };
  });
  if (!data) notFound();

  const { f, catalog, index, snapshot, today, lastYear, timeline, heat, trend, drift, events, alerts, from } =
    data;
  const machine = catalog.machines[index];
  const at = (i: number) => catalog.machines[(i + catalog.machines.length) % catalog.machines.length];
  const link = (i: number) => ({ href: `/machines/${at(i).id}`, label: at(i).name });
  const yoy = delta(today.kwh ?? null, lastYear.kwh ?? null);
  const unhealthy = (drift?.deviationPct ?? 0) > 15;

  return (
    <TravelNav
      prev={link(index - 1)}
      next={link(index + 1)}
      overview={{ href: "/machines", label: "Factory floor" }}
    >
      <ChapterCard
        index={index + 1}
        total={catalog.machines.length}
        eyebrow="Machine"
        title={machine.name}
        subtitle={machine.line ?? machine.plant}
      />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-heading text-2xl font-bold">{machine.name}</h1>
        <FilterBar plants={catalog.plants} compare={false} />
      </div>
      <div className="grid gap-3 xl:grid-cols-3">
        <div className="space-y-3">
          <PassCard
            variant="machine"
            id={machine.type.replace("_", " ")}
            title={`${machine.name} · ${machine.plant}`}
            figure={format(snapshot.kwNow, "kw")}
            figureLabel={`rated ${format(snapshot.ratedKw, "kw")} · as of ${snapshot.asOf ?? "no data"}`}
            facts={[
              { label: `kWh on ${snapshot.day ?? "—"}`, value: format(snapshot.kwhToday, "number") },
              { label: "₹ that day", value: format(snapshot.costToday, "inr") },
              { label: "Period kWh vs last year", value: format(yoy.percent, "percent") },
              { label: "vs baseline", value: format(drift?.deviationPct, "percent") },
              { label: "kWh per unit", value: format(today.kwh_per_unit, "decimal") },
              { label: "Idle share", value: format(today.idle_share, "ratio") },
            ]}
            status={
              unhealthy
                ? { tone: "bad", label: "Check health" }
                : { tone: stateTone(snapshot.state), label: STATE_LABEL[snapshot.state] }
            }
            spark={trend.rows.map((r) => r.values.kwh ?? 0)}
          />
          <ActionPills
            actions={[
              {
                kind: "ask-ai",
                label: "Ask AI",
                prompt: `What stands out about ${machine.name} between ${f.current.from} and ${f.current.to}?`,
              },
              {
                kind: "ask-ai",
                label: "Compare",
                prompt: `Compare ${machine.name} for ${f.current.from} to ${f.current.to} with the same period last year, per unit.`,
              },
              { kind: "ghost", label: "Show idle hours", href: "#heatmap" },
              { kind: "primary", label: "Next machine →", href: `${link(index + 1).href}?dir=next` },
            ]}
          />
        </div>
        <Card className="xl:col-span-2">
          <StateTimeline
            title={`Power draw with machine state, ${from} to ${f.current.to}`}
            data={timeline}
          />
        </Card>
        <Card className="xl:col-span-2">
          <div id="heatmap">
            <ChartRenderer
              spec={{
                type: "heatmap",
                title: "Average kWh by hour and weekday",
                subtitle: "Last 8 weeks",
                x: { key: "hour" },
                yKey: "day",
                series: [{ name: "kWh", key: "kwh" }],
                data: heat.map((h) => ({
                  hour: String(h.hod).padStart(2, "0"),
                  day: WEEKDAYS[h.dow - 1],
                  kwh: Math.round(h.kwh * 10) / 10,
                })),
              }}
            />
          </div>
        </Card>
        <Card>
          <h3 className="font-heading font-bold">Events and alerts</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {alerts.map((a) => (
              <li key={a.id}>
                <strong>{a.open ? "Open alert" : "Resolved"}:</strong> {a.message}
              </li>
            ))}
            {events.map((e, i) => (
              <li key={i}>
                <span className="text-ink/60">{e.at}</span> · {e.kind}
                {e.duration ? ` (${e.duration} min)` : ""}: {e.note}
              </li>
            ))}
            {!alerts.length && !events.length && <li className="text-ink/60">Nothing logged.</li>}
          </ul>
        </Card>
        <Card className="xl:col-span-3">
          <ChartRenderer
            spec={{
              type: "line",
              title: today.kwh_per_unit ? "Weekly kWh per unit against the baseline" : "Weekly energy",
              subtitle: `Baseline: ${baselineFor(f.current).from} to ${baselineFor(f.current).to}`,
              x: { key: "week" },
              y: { unit: today.kwh_per_unit ? "kWh/unit" : "kWh" },
              series: [
                { name: "Actual", key: "actual", highlight: true },
                ...(today.kwh_per_unit && drift ? [{ name: "Baseline", key: "baseline" }] : []),
              ],
              // The first and last buckets are usually part weeks.
              data: trend.rows.slice(1, -1).map((r) => ({
                week: r.bucket!,
                actual: today.kwh_per_unit ? (r.values.kwh_per_unit ?? null) : Math.round(r.values.kwh ?? 0),
                baseline: drift?.baseline ?? null,
              })),
            }}
          />
        </Card>
      </div>
    </TravelNav>
  );
}
