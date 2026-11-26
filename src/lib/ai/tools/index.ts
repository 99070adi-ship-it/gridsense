import { createRowCache, type ToolContext } from "./context";
import { dataTools } from "./data";
import { withMoneyText } from "./money";
import { uiTools } from "./ui";

export type { ToolContext } from "./context";

/** One cache per request, so dataRefs never cross users or organisations. */
export function createTools(ctx: ToolContext) {
  const cache = createRowCache();
  const data = dataTools(ctx, cache);
  // Only what the model reads gains the text; charts and tables keep the plain numbers.
  for (const t of Object.values(data)) {
    t.toModelOutput = ({ output }: { output: unknown }) => ({
      type: "json" as const,
      value: JSON.parse(JSON.stringify(withMoneyText(output) ?? null)),
    });
  }
  return { ...data, ...uiTools(ctx, cache) };
}
export type AnalystTools = ReturnType<typeof createTools>;
