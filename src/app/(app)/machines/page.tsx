import { FilterBar } from "@/components/app/FilterBar";
import { Card, PageHeader } from "@/components/app/ui";
import { DataTable } from "@/components/charts/DataTable";
import { SpatialStage } from "@/components/twin/SpatialStage";
import { powerVsBaseline } from "@/lib/analytics/anomalies";
import { getCatalog } from "@/lib/analytics/catalog";
import { queryMetrics } from "@/lib/analytics/queryBuilder";
import { pageData } from "@/lib/analytics/server";
import { machineSnapshots } from "@/lib/analytics/snapshots";
import { parseFilters, type SearchParams } from "@/lib/filters";

export default async function Machines({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const { data } = await pageData(async (tx, ctx) => {
    const f = parseFilters(params, ctx.timezone);
    const catalog = await getCatalog(tx, ctx);
    const common = { range: f.current, filters: f.filters, groupBy: ["machine" as const] };
    const metrics = await queryMetrics(tx, ctx, {
      ...common,
      metrics: ["kwh", "cost_inr", "kwh_per_unit", "utilisation", "idle_share"],
    });
    const daily = await queryMetrics(tx, ctx, { ...common, metrics: ["kwh"], grain: "day" });
    const baseline = await powerVsBaseline(tx, ctx, f.current, f.filters);
    const snapshots = (await machineSnapshots(tx, ctx)).filter(
      (m) => (!f.plantId || m.plantId === f.plantId) && (!f.lineId || m.lineId === f.lineId),
    );
    return { f, catalog, metrics, daily, baseline, snapshots };
  });
  const { f, catalog, metrics, daily, baseline, snapshots } = data;

  const table = metrics.rows.map((r) => {
    const id = r.ids.machine!;
    const info = catalog.machines.find((m) => m.id === id);
    return {
      machine: r.keys.machine!,
      href: `/machines/${id}`,
      type: info?.type.replace("_", " ") ?? "",
      kwh: r.values.kwh ?? null,
      cost: r.values.cost_inr ?? null,
      sec: r.values.kwh_per_unit ?? null,
      util: r.values.utilisation ?? null,
      idle: r.values.idle_share ?? null,
      drift: baseline.find((b) => b.machineId === id)?.deviationPct ?? null,
      spark: daily.rows.filter((d) => d.ids.machine === id).map((d) => d.values.kwh ?? 0),
    };
  });

  return (
    <>
      <PageHeader title="Machines" note={`${f.current.from} to ${f.current.to}`}>
        <FilterBar
          plants={catalog.plants}
          lines={catalog.lines.filter((l) => !f.plantId || l.plantId === f.plantId)}
          compare={false}
        />
      </PageHeader>
      <SpatialStage machines={snapshots} />
      <Card className="mt-3">
        <DataTable
          initialSort={{ id: "kwh", desc: true }}
          rows={table}
          columns={[
            { key: "machine", label: "Machine", hrefKey: "href" },
            { key: "type", label: "Type" },
            { key: "kwh", label: "kWh", format: "number" },
            { key: "cost", label: "Energy ₹", format: "inr" },
            { key: "sec", label: "kWh/unit", format: "decimal" },
            { key: "util", label: "Utilisation", format: "ratio" },
            { key: "idle", label: "Idle share", format: "ratio" },
            { key: "drift", label: "vs baseline", format: "percent" },
            { key: "spark", label: "Daily kWh", format: "spark" },
          ]}
        />
      </Card>
    </>
  );
}
