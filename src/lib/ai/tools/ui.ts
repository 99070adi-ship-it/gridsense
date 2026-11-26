/** Presentation tools. They fetch nothing; the browser renders what they return. */
import { tool } from "ai";
import { z } from "zod";
import { chartSpecSchema, type ChartSpec } from "@/lib/ai/chartSpec";
import type { createRowCache, Row, ToolContext } from "./context";
import { resolveName } from "./filters";

export const tableSpecSchema = z.object({
  title: z.string(),
  columns: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        format: z.enum(["text", "number", "inr", "kwh", "decimal", "ratio", "percent"]).optional(),
      }),
    )
    .min(1)
    .max(12),
  dataRef: z.string().optional(),
  rows: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))
    .max(200)
    .optional(),
});

export const insightSchema = z.object({
  headline: z.string(),
  figure: z.string().describe("The one big number, already formatted"),
  unit: z.string(),
  delta: z.string().optional(),
  deltaLabel: z.string().optional(),
  /** The card shows four; extra ones are dropped rather than failing the whole card. */
  facts: z.array(z.object({ label: z.string(), value: z.string() })).max(8),
  tone: z.enum(["good", "bad", "neutral"]),
  joke: z.string().optional(),
});

export const actionsSchema = z.object({
  actions: z
    .array(
      z.object({
        label: z.string().max(100),
        kind: z.enum(["ask-ai", "navigate", "compare", "draft"]),
        payload: z
          .string()
          .describe("For navigate, an app path such as /costs; otherwise the question to ask next"),
      }),
    )
    .max(3),
});

export const focusSchema = z.object({
  target: z.object({
    type: z.enum(["plant", "line", "machine", "customer", "event"]),
    id: z.string().describe("Id, or name for a plant, line or machine"),
  }),
  highlight: z.array(z.string()).optional(),
});

export function uiTools(ctx: ToolContext, cache: ReturnType<typeof createRowCache>) {
  const referenced = (dataRef: string | undefined, inline: Row[] | undefined) => {
    if (!dataRef) return inline ?? [];
    const found = cache.get(dataRef);
    if (!found)
      throw new Error(`Unknown dataRef "${dataRef}". Use one returned by a data tool in this turn.`);
    return found.slice(0, 800);
  };
  const checkColumns = (rows: Row[], keys: string[]) => {
    const have = Object.keys(rows[0] ?? {});
    const missing = rows.length ? keys.filter((k) => !have.includes(k)) : [];
    if (missing.length)
      throw new Error(`Columns ${missing.join(", ")} are not in the data. Available: ${have.join(", ")}`);
  };
  /** The model already has the numbers; echoing the rows back would waste context. */
  const brief = (what: string) => () => ({ type: "text" as const, value: `${what} shown to the user.` });

  return {
    render_chart: tool({
      description: "Draw a chart for the user from a dataRef (preferred) or small inline data.",
      inputSchema: chartSpecSchema,
      execute: async (spec): Promise<ChartSpec> => {
        const data = referenced(spec.dataRef, spec.data as Row[] | undefined);
        checkColumns(data, [
          ...(spec.x ? [spec.x.key] : []),
          ...spec.series.map((s) => s.key),
          ...(spec.yKey ? [spec.yKey] : []),
        ]);
        return { ...spec, dataRef: undefined, data };
      },
      toModelOutput: brief("Chart"),
    }),
    render_table: tool({
      description: "Show a table from a dataRef or inline rows.",
      inputSchema: tableSpecSchema,
      execute: async (spec) => {
        const rows = referenced(spec.dataRef, spec.rows);
        checkColumns(
          rows,
          spec.columns.map((c) => c.key),
        );
        return { title: spec.title, columns: spec.columns, rows: rows.slice(0, 200) };
      },
      toModelOutput: brief("Table"),
    }),
    render_insight: tool({
      description: "The headline card shown above the chart. Every figure must come from a tool result.",
      inputSchema: insightSchema,
      execute: async (insight) => ({
        ...insight,
        facts: insight.facts.slice(0, 4),
        joke: ctx.tone === "professional" ? undefined : insight.joke,
      }),
      toModelOutput: brief("Insight card"),
    }),
    suggest_actions: tool({
      description: "Up to three next-step buttons under the answer.",
      inputSchema: actionsSchema,
      execute: async (input) => ({
        // Only in-app paths may be navigated to.
        actions: input.actions.filter(
          (a) => a.kind !== "navigate" || /^\/(?!\/)[a-z0-9\-/?=&:]*$/i.test(a.payload),
        ),
      }),
      toModelOutput: brief("Buttons"),
    }),
    focus_view: tool({
      description:
        'Move the factory view to a machine, line, plant, customer or event. Display only; it changes nothing. Input shape: {"target":{"type":"machine","id":"CNC-07"}}.',
      inputSchema: focusSchema,
      execute: async ({ target, highlight }) => {
        const { catalog } = ctx;
        const list: { id: string; name: string }[] | null =
          target.type === "machine"
            ? catalog.machines
            : target.type === "line"
              ? catalog.lines
              : target.type === "plant"
                ? catalog.plants
                : null;
        const id = list ? resolveName(list, target.id, target.type).id : z.uuid().parse(target.id);
        const href = {
          machine: `/machines?focus=machine:${id}`,
          line: `/production?line=${id}`,
          plant: `/machines?plant=${id}`,
          customer: `/customers/${id}`,
          event: `/alerts?focus=event:${id}`,
        }[target.type];
        return { target: { type: target.type, id }, href, highlight };
      },
      toModelOutput: brief("View"),
    }),
  };
}
