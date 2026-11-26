import { FilterBar } from "@/components/app/FilterBar";
import { Card, PageHeader } from "@/components/app/ui";
import { ChartRenderer } from "@/components/charts/ChartRenderer";
import { DataTable } from "@/components/charts/DataTable";
import { ActionPills } from "@/components/motion/ActionPills";
import { ChapterCard } from "@/components/motion/ChapterCard";
import { DiveLink } from "@/components/motion/DiveLink";
import { PassCard } from "@/components/motion/PassCard";
import { TravelNav } from "@/components/motion/TravelNav";
import { getCatalog } from "@/lib/analytics/catalog";
import { queryMetrics } from "@/lib/analytics/queryBuilder";
import { pageData } from "@/lib/analytics/server";
import { addDays } from "@/lib/analytics/timeRanges";
import { parseFilters, type SearchParams } from "@/lib/filters";
import { format } from "@/lib/format";

const METRICS = ["units_good", "kwh", "kwh_per_unit", "reject_rate"] as const;

export default async function Production({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const { data } = await pageData(async (tx, ctx) => {
    const f = parseFilters(params, ctx.timezone);
    const catalog = await getCatalog(tx, ctx);
    const base = { metrics: [...METRICS], range: f.current, filters: f.filters };
    const lines = await queryMetrics(tx, ctx, { ...base, groupBy: ["line"] });
    const shifts = await queryMetrics(tx, ctx, { ...base, groupBy: ["shift"] });
    const products = await queryMetrics(tx, ctx, { ...base, groupBy: ["product"] });
    const trend = await queryMetrics(tx, ctx, {
      metrics: ["kwh_per_unit"],
      range: { from: addDays(f.current.to, -181), to: f.current.to },
      filters: f.filters,
      groupBy: ["line"],
      grain: "month",
    });
    return { f, catalog, lines, shifts, products, trend };
  });
  const { f, catalog, lines, shifts, products, trend } = data;
  const real = lines.rows
    .filter((r) => r.ids.line && (r.values.units_good ?? 0) > 0)
    .sort((a, b) => a.keys.line!.localeCompare(b.keys.line!));
  const maxUnits = Math.max(...real.map((r) => r.values.units_good ?? 0), 1);
  const index = real.findIndex((r) => r.ids.line === f.lineId);
  const focused = index >= 0 ? real[index] : null;
  const href = (lineId: string) =>
    `/production?${new URLSearchParams({ ...(params as Record<string, string>), line: lineId })}`;
  const at = (i: number) => real[(i + real.length) % real.length];

  const trendLines = [
    ...new Set(
      trend.rows.filter((r) => r.ids.line && r.values.kwh_per_unit != null).map((r) => r.keys.line!),
    ),
  ].sort();
  const months = [...new Set(trend.rows.map((r) => r.bucket!))].sort();
  const secChart = (
    <ChartRenderer
      spec={{
        type: "line",
        title: "Energy per unit by month",
        subtitle: "Last 6 months; lines differ in product, so compare each with itself",
        x: { key: "month" },
        y: { unit: "kWh/unit" },
        series: trendLines.map((name, i) => ({ name, key: `l${i}` })),
        data: months.map((m) => ({
          month: m.slice(0, 7),
          ...Object.fromEntries(
            trendLines.map((name, i) => [
              `l${i}`,
              trend.rows.find((r) => r.bucket === m && r.keys.line === name)?.values.kwh_per_unit ?? null,
            ]),
          ),
        })),
      }}
    />
  );
  const table = (rows: typeof lines.rows, key: "shift" | "product", label: string) => (
    <DataTable
      rows={rows
        .filter((r) => (r.values.units_good ?? 0) > 0)
        .map((r) => ({
          name: r.keys[key]!,
          units: r.values.units_good ?? null,
          sec: r.values.kwh_per_unit ?? null,
          reject: r.values.reject_rate ?? null,
        }))}
      columns={[
        { key: "name", label },
        { key: "units", label: "Good units", format: "number" },
        { key: "sec", label: "kWh/unit", format: "decimal" },
        { key: "reject", label: "Reject rate", format: "ratio" },
      ]}
    />
  );
  const pass = (r: (typeof real)[number]) => (
    <PassCard
      variant="insight"
      id="Line pass"
      title={r.keys.line!}
      figure={format(r.values.kwh_per_unit, "decimal")}
      figureLabel="kWh per good unit"
      facts={[
        { label: "Good units", value: format(r.values.units_good, "number") },
        { label: "Energy", value: format(r.values.kwh, "energy") },
        { label: "Reject rate", value: format(r.values.reject_rate, "ratio") },
        { label: "Period", value: `${f.current.from.slice(5)} → ${f.current.to.slice(5)}` },
      ]}
    />
  );

  const header = (
    <PageHeader title="Production" note={`${f.current.from} to ${f.current.to}`}>
      <FilterBar plants={catalog.plants} compare={false} />
    </PageHeader>
  );

  if (focused) {
    return (
      <>
        {header}
        <TravelNav
          overview={{ href: "/production", label: "All lines" }}
          prev={{ href: href(at(index - 1).ids.line!), label: at(index - 1).keys.line! }}
          next={{ href: href(at(index + 1).ids.line!), label: at(index + 1).keys.line! }}
        >
          <ChapterCard index={index + 1} total={real.length} eyebrow="Line" title={focused.keys.line!} />
          <div className="grid gap-3 xl:grid-cols-3">
            <div className="space-y-3">
              {pass(focused)}
              <ActionPills
                actions={[
                  {
                    kind: "ask-ai",
                    label: "Compare shifts",
                    prompt: `Compare the shifts on ${focused.keys.line} for ${f.current.from} to ${f.current.to}.`,
                  },
                  {
                    kind: "ask-ai",
                    label: "Ask AI",
                    prompt: `How can ${focused.keys.line} use less energy per unit?`,
                  },
                ]}
              />
            </div>
            <Card className="xl:col-span-2">
              <h3 className="font-heading font-bold">Shift chapters</h3>
              {table(shifts.rows, "shift", "Shift")}
            </Card>
            <Card className="xl:col-span-3">{secChart}</Card>
          </div>
        </TravelNav>
      </>
    );
  }

  return (
    <>
      {header}
      <section aria-label="Production lanes" className="space-y-2">
        {real.map((r) => (
          <DiveLink
            key={r.ids.line}
            href={href(r.ids.line!)}
            className="block rounded-2xl border border-white/10 p-3 hover:bg-white/5"
          >
            <p className="flex flex-wrap justify-between gap-2 text-sm font-semibold">
              <span>{r.keys.line}</span>
              <span className="opacity-70">
                {format(r.values.units_good, "number")} units · {format(r.values.kwh_per_unit, "decimal")}{" "}
                kWh/unit
              </span>
            </p>
            <div aria-hidden="true" className="relative mt-2 h-3 overflow-hidden rounded-full bg-white/5">
              {/* Token speed follows throughput. */}
              <div
                className="lane-flow absolute inset-y-0 -left-8 right-0"
                style={{
                  animationDuration: `${Math.max(0.4, (maxUnits / (r.values.units_good ?? 1)) * 0.6)}s`,
                }}
              />
            </div>
          </DiveLink>
        ))}
        {real.length === 0 && <p className="text-sm opacity-70">No production logged for this selection.</p>}
      </section>
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card className="xl:col-span-2">{secChart}</Card>
        <Card>
          <h3 className="font-heading font-bold">By shift</h3>
          {table(shifts.rows, "shift", "Shift")}
        </Card>
        <Card>
          <h3 className="font-heading font-bold">By product</h3>
          {table(products.rows, "product", "Product")}
        </Card>
      </div>
    </>
  );
}
