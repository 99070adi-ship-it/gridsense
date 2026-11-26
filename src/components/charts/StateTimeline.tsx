"use client";

import ReactECharts from "echarts-for-react";
import { useReducedMotion } from "motion/react";

const BAND = {
  idle: "rgba(245,166,35,0.25)",
  off: "rgba(26,21,18,0.08)",
  fault: "rgba(229,72,77,0.35)",
} as const;

/** kW line over shaded bands for idle, off and fault. Running is unshaded. */
export function StateTimeline({
  title,
  data,
}: {
  title: string;
  data: { t: string; kw: number; state: string }[];
}) {
  const reduced = useReducedMotion();
  const bands: object[][] = [];
  for (let i = 0; i < data.length;) {
    let j = i;
    while (j + 1 < data.length && data[j + 1].state === data[i].state) j++;
    const color = BAND[data[i].state as keyof typeof BAND];
    if (color)
      bands.push([
        { xAxis: data[i].t, name: "", itemStyle: { color } },
        { xAxis: data[Math.min(j + 1, data.length - 1)].t },
      ]);
    i = j + 1;
  }
  return (
    <figure>
      <figcaption>
        <h3 className="font-heading font-bold">{title}</h3>
        <p className="text-ink/60 text-xs">Shading: amber idle · grey off · red fault. Scroll to zoom.</p>
      </figcaption>
      <ReactECharts
        style={{ height: 300 }}
        notMerge
        option={{
          animation: !reduced,
          grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
          tooltip: { trigger: "axis" },
          dataZoom: [{ type: "inside" }],
          xAxis: { type: "category", data: data.map((d) => d.t), axisLabel: { hideOverlap: true } },
          yAxis: { type: "value", name: "kW" },
          series: [
            {
              name: "kW",
              type: "line",
              showSymbol: false,
              color: "#ff6a13",
              data: data.map((d) => d.kw),
              markArea: { data: bands },
            },
          ],
        }}
      />
    </figure>
  );
}
