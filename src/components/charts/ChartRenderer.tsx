"use client";

import ReactECharts from "echarts-for-react";
import { useReducedMotion } from "motion/react";
import type { ChartSpec } from "@/lib/ai/chartSpec";
import { chartOption } from "./chartOption";

/** Charts draw in on enter (§7A DrawChart) unless the viewer prefers reduced motion. */
export function ChartRenderer({ spec, height = 320 }: { spec: ChartSpec; height?: number }) {
  const reduced = useReducedMotion();
  return (
    <figure className="min-w-0">
      <figcaption>
        <h3 className="font-heading text-base font-bold">{spec.title}</h3>
        {spec.subtitle && <p className="text-ink/60 text-xs">{spec.subtitle}</p>}
      </figcaption>
      {spec.type === "kpi" ? (
        <p className="font-heading text-signal py-4 text-4xl font-bold">
          {String(spec.data?.[0]?.[spec.series[0].key] ?? "—")} {spec.y?.unit}
        </p>
      ) : !spec.data?.length ? (
        <p className="text-ink/60 py-8 text-sm">No data for this selection.</p>
      ) : (
        <ReactECharts option={chartOption(spec, !reduced)} notMerge style={{ height, width: "100%" }} />
      )}
    </figure>
  );
}
