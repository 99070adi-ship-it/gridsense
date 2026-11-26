/** ChartSpec → ECharts option. Pure, so it can be tested without a browser. */
import type { ChartSpec } from "@/lib/ai/chartSpec";

const INK = "#1a1512";
const MUTED = "#6f645c";
export const PALETTE = [
  "#ff6a13",
  "#1a1512",
  "#9c8f84",
  "#c9964f",
  "#5b6c7d",
  "#8a5a44",
  "#cbbba6",
  "#3f6f6a",
];

export function chartOption(spec: ChartSpec, animate = true): Record<string, unknown> {
  const data = spec.data ?? [];
  const xKey = spec.x?.key ?? "x";
  const base = {
    color: PALETTE,
    animation: animate,
    animationDuration: 900,
    textStyle: { color: INK, fontFamily: "inherit" },
    grid: { left: 8, right: 8, top: 56, bottom: 8, containLabel: true },
    toolbox: { feature: { saveAsImage: { title: "PNG", name: spec.title } }, right: 0 },
  };

  if (spec.type === "pie") {
    return {
      ...base,
      tooltip: { trigger: "item" },
      series: [
        {
          type: "pie",
          radius: ["40%", "70%"],
          data: data.map((d) => ({ name: String(d[xKey]), value: d[spec.series[0].key] })),
        },
      ],
    };
  }

  const categories = [...new Set(data.map((d) => String(d[xKey])))];

  if (spec.type === "heatmap") {
    const yKey = spec.yKey ?? "y";
    const yCategories = [...new Set(data.map((d) => String(d[yKey])))];
    const values = data.map((d) => Number(d[spec.series[0].key] ?? 0));
    return {
      ...base,
      tooltip: { position: "top" },
      grid: { ...base.grid, bottom: 48 },
      xAxis: { type: "category", data: categories },
      yAxis: { type: "category", data: yCategories, inverse: true },
      visualMap: {
        min: Math.min(...values, 0),
        max: Math.max(...values, 1),
        orient: "horizontal",
        left: "center",
        bottom: 0,
        inRange: { color: ["#f1e8dc", "#ffb27a", "#ff6a13", "#7a2f00"] },
      },
      series: [
        {
          type: "heatmap",
          data: data.map((d) => [
            categories.indexOf(String(d[xKey])),
            yCategories.indexOf(String(d[yKey])),
            d[spec.series[0].key],
          ]),
        },
      ],
    };
  }

  const horizontal = spec.type === "horizontal_bar";
  const kind =
    spec.type === "line" || spec.type === "area" ? "line" : spec.type === "scatter" ? "scatter" : "bar";
  const valueAxis = (axis?: { label?: string; unit?: string }) => ({
    type: "value",
    name: axis?.unit ?? axis?.label,
    nameTextStyle: { color: MUTED },
    axisLabel: { color: MUTED },
    splitLine: { lineStyle: { color: "#1a151214" } },
  });
  const categoryAxis =
    spec.type === "scatter"
      ? { ...valueAxis({ label: spec.x?.label }), scale: true }
      : {
          type: "category",
          data: categories,
          axisLabel: { color: MUTED, hideOverlap: true },
          inverse: horizontal,
        };
  const values = spec.y2
    ? [valueAxis(spec.y), { ...valueAxis(spec.y2), splitLine: { show: false } }]
    : valueAxis(spec.y);

  return {
    ...base,
    tooltip: { trigger: spec.type === "scatter" ? "item" : "axis" },
    legend: { show: spec.series.length > 1, top: 0, left: 0, textStyle: { color: INK } },
    dataZoom: categories.length > 40 ? [{ type: "inside" }] : undefined,
    xAxis: horizontal ? values : categoryAxis,
    yAxis: horizontal ? categoryAxis : values,
    series: spec.series.map((s, i) => ({
      name: s.name,
      type: spec.y2 && s.axis === "y2" ? "line" : kind,
      yAxisIndex: spec.y2 && s.axis === "y2" ? 1 : 0,
      stack: spec.type === "stacked_bar" ? "total" : undefined,
      areaStyle: spec.type === "area" ? { opacity: 0.25 } : undefined,
      showSymbol: kind === "line" ? categories.length < 40 : undefined,
      itemStyle: s.highlight ? { color: PALETTE[0] } : undefined,
      data:
        spec.type === "scatter"
          ? data.map((d) => [d[xKey], d[s.key]])
          : categories.map((c) => data.find((d) => String(d[xKey]) === c)?.[s.key] ?? null),
      markLine:
        i === 0 && spec.annotations?.length
          ? {
              symbol: "none",
              data: spec.annotations.map((a) => ({
                [horizontal ? "yAxis" : "xAxis"]: String(a.x),
                label: { formatter: a.label },
              })),
            }
          : undefined,
    })),
  };
}
