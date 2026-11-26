/** ARCHITECTURE.md §10.4. Shared by dashboard pages and the AI's render_chart tool. */
import { z } from "zod";

export const chartSpecSchema = z.object({
  type: z.enum([
    "line",
    "area",
    "bar",
    "grouped_bar",
    "stacked_bar",
    "horizontal_bar",
    "pie",
    "heatmap",
    "scatter",
    "kpi",
  ]),
  title: z.string().describe("States the finding"),
  subtitle: z.string().optional().describe("Resolved date ranges"),
  x: z
    .object({
      key: z.string(),
      label: z.string().optional(),
      type: z.enum(["time", "category", "value"]).optional(),
    })
    .optional(),
  y: z.object({ label: z.string().optional(), unit: z.string().optional() }).optional(),
  y2: z.object({ label: z.string().optional(), unit: z.string().optional() }).optional(),
  /** Heatmap only: the column holding the row category. */
  yKey: z.string().optional(),
  series: z
    .array(
      z.object({
        name: z.string(),
        key: z.string(),
        axis: z.enum(["y", "y2"]).optional(),
        highlight: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(12),
  dataRef: z.string().optional(),
  data: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))
    .max(800)
    .optional(),
  annotations: z.array(z.object({ x: z.union([z.string(), z.number()]), label: z.string() })).optional(),
});

export type ChartSpec = z.infer<typeof chartSpecSchema>;
