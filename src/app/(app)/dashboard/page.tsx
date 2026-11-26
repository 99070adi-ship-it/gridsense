import { FilterBar } from "@/components/app/FilterBar";
import { Card, DeltaText, Kpi, PageHeader } from "@/components/app/ui";
import { ChartRenderer } from "@/components/charts/ChartRenderer";
import { ActionPills } from "@/components/motion/ActionPills";
import { DiveLink } from "@/components/motion/DiveLink";
import { PassCard } from "@/components/motion/PassCard";
import { Stagger } from "@/components/motion/Stagger";
import { findAnomalies, idleRanking, powerVsBaseline } from "@/lib/analytics/anomalies";
import { getCatalog } from "@/lib/analytics/catalog";
import { delta } from "@/lib/analytics/comparePeriods";
import { queryMetrics } from "@/lib/analytics/queryBuilder";
import { pageData } from "@/lib/analytics/server";
import { loadTariffs } from "@/lib/analytics/cost";
import { parseFilters, type SearchParams } from "@/lib/filters";
import { format } from "@/lib/format";
import { sql } from "drizzle-orm";
import { rows } from "@/lib/analytics/context";

const KPIS = ["kwh", "cost_inr", "kwh_per_unit", "idle_share", "max_demand_kva", "units_good"] as const;

export default async function Dashboard({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const { app, data } = await pageData(async (tx, ctx) => {
    const f = parseFilters(params, ctx.timezone);
    const totals = async (range: typeof f.current) =>
      (await queryMetrics(tx, ctx, { metrics: [...KPIS], range, filters: f.filters })).rows[0]?.values ?? {};
    const current = await totals(f.current);
    const previous = await totals(f.previous);
    const lastYear = await totals(f.lastYear);
    const daily = await queryMetrics(tx, ctx, {
      metrics: ["kwh", "units_good"],
      range: f.current,
      filters: f.filters,
      grain: "day",
    });
    const idle = (await idleRanking(tx, ctx, f.current, f.filters)).slice(0, 5);
    const alerts = await rows<{ id: string; severity: string; message: string }>(
      tx,
      sql`select id::text, severity, message from alerts where resolved_at is null order by ts desc limit 5`,
    );
    const drift = (await powerVsBaseline(tx, ctx, f.current, f.filters))[0];
    const catalog = await getCatalog(tx, ctx);
    const tariffs = await loadTariffs(tx);
    const peaks = await findAnomalies(tx, ctx, {
      kind: "demand_peak",
      range: f.current,
      filters: f.filters,
      top: 1,
    });
    const contract = [...tariffs.entries()]
      .filter(([id]) => !f.plantId || id === f.plantId)
      .reduce((a, [, t]) => a + t.contractDemandKva, 0);
    return {
      f,
      current,
      previous,
      lastYear,
      daily,
      idle,
      alerts,
      drift,
      catalog,
      peak: peaks.findings[0] as { kva: number; contractKva: number; plant: string } | undefined,
      contract,
    };
  });

  const { f, current, previous, lastYear, daily, idle, alerts, drift, catalog, peak } = data;
  const query = new URLSearchParams(params as Record<string, string>).toString();
  const kpi = (
    key: (typeof KPIS)[number],
    label: string,
    kind: Parameters<typeof format>[1],
    href: string,
    higher = false,
  ) => {
    const [other, text] = f.compare === "yoy" ? [lastYear, "vs last year"] : [previous, "vs previous period"];
    const second = f.compare === "yoy" ? [previous, "vs previous period"] : [lastYear, "vs last year"];
    return (
      <DiveLink key={key} href={`${href}?${query}`} className="block h-full">
        <Kpi label={label} value={current[key] ?? null} kind={kind!}>
          <DeltaText
            delta={delta(current[key] ?? null, other[key] ?? null)}
            label={text as string}
            higherIsBetter={higher}
          />
          <DeltaText
            delta={delta(current[key] ?? null, (second[0] as typeof current)[key] ?? null)}
            label={second[1] as string}
            higherIsBetter={higher}
          />
          {key === "max_demand_kva" && peak && (
            <p className="text-ink/60 text-xs">
              Highest plant: {peak.plant.split(" ")[0]} at{" "}
              {format((peak.kva / peak.contractKva) * 100, "number")}% of contract
            </p>
          )}
        </Kpi>
      </DiveLink>
    );
  };

  const top = idle[0];
  const showDrift = drift && drift.deviationPct > 15;

  return (
    <>
      <PageHeader title="Dashboard" note={`${f.current.from} to ${f.current.to} · complete days`}>
        <FilterBar plants={catalog.plants} />
      </PageHeader>
      {params.denied && (
        <p role="alert" className="bg-fault/20 mb-3 rounded-2xl p-3 text-sm">
          Your role does not allow that page.
        </p>
      )}

      <Stagger className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {kpi("kwh", "Energy", "energy", "/machines")}
        {kpi("cost_inr", "Energy cost (with ToD)", "inr", "/costs")}
        {kpi("kwh_per_unit", "kWh per unit", "decimal", "/production")}
        {kpi("idle_share", "Idle share", "ratio", "/machines")}
        {kpi("max_demand_kva", "Max demand (sum of plants)", "kva", "/costs")}
      </Stagger>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <ChartRenderer
            spec={{
              type: "line",
              title: "Daily energy against output",
              x: { key: "day" },
              y: { unit: "kWh" },
              y2: { unit: "units" },
              series: [
                { name: "Energy (kWh)", key: "kwh" },
                { name: "Good units", key: "units", axis: "y2" },
              ],
              data: daily.rows.map((r) => ({
                day: r.bucket!,
                kwh: Math.round(r.values.kwh ?? 0),
                units: r.values.units_good ?? 0,
              })),
            }}
          />
        </Card>
        {top ? (
          <PassCard
            variant="insight"
            title={
              showDrift ? `${drift.machine} is drawing more than usual` : `${top.machine} idles the most`
            }
            figure={showDrift ? `+${format(drift.deviationPct, "number")}%` : format(top.idleCostInr, "inr")}
            figureLabel={showDrift ? `${drift.basis} vs its baseline` : "idle energy cost this period"}
            facts={[
              { label: "Top idle machine", value: top.machine },
              { label: "Idle energy", value: format(top.idleKwh, "energy") },
              { label: "Idle cost", value: format(top.idleCostInr, "inr") },
              { label: "Idle on Sundays", value: format(top.sundayShare, "ratio") },
            ]}
            status={{ tone: "bad", label: "Worth a look" }}
          >
            <div className="mt-3">
              <ActionPills
                actions={[
                  {
                    kind: "primary",
                    label: "Show me",
                    href: `/machines/${showDrift ? drift.machineId : top.machineId}`,
                  },
                  {
                    kind: "ask-ai",
                    label: "Ask a follow-up",
                    prompt: `Why is ${showDrift ? drift.machine : top.machine} wasting energy, and what should we do?`,
                  },
                ]}
              />
            </div>
          </PassCard>
        ) : (
          <Card>No readings in this period.</Card>
        )}

        <Card className="xl:col-span-2">
          <ChartRenderer
            height={240}
            spec={{
              type: "horizontal_bar",
              title: "Top 5 machines by idle energy",
              x: { key: "machine" },
              y: { unit: "kWh" },
              series: [{ name: "Idle kWh", key: "kwh", highlight: true }],
              data: idle.map((i) => ({ machine: i.machine, kwh: Math.round(i.idleKwh) })),
            }}
          />
        </Card>
        <Card>
          <h3 className="font-heading font-bold">Open alerts</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {alerts.map((a) => (
              <li key={a.id}>
                <DiveLink href={`/alerts?focus=alert:${a.id}`} className="flex gap-2">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${a.severity === "critical" ? "bg-fault" : "bg-signal"}`}
                  />
                  <span>
                    <span className="sr-only">{a.severity}: </span>
                    {a.message}
                  </span>
                </DiveLink>
              </li>
            ))}
            {alerts.length === 0 && <li className="text-ink/60">No open alerts.</li>}
          </ul>
        </Card>
      </div>
      <p className="mt-3 text-xs opacity-60">
        {app.org.name}. Energy cost covers the energy charge with time-of-day rates; demand and fixed charges
        are on Costs.
      </p>
    </>
  );
}
