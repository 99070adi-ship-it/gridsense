/** One step of the analyst's work: what it is doing, then what it covered. Expands to the inputs. */
import { Check, LoaderCircle, TriangleAlert } from "lucide-react";

export const TOOL_LABELS: Record<string, string> = {
  get_catalog: "Reading the plant list",
  query_metrics: "Crunching meters",
  compare_periods: "Comparing periods",
  find_anomalies: "Looking for anomalies",
  cost_breakdown: "Rebuilding the bill",
  simulate_savings: "Simulating the what-if",
  query_crm: "Checking orders",
  query_dataset: "Reading your upload",
  run_readonly_sql: "Running a read-only query",
};

type Output = {
  rowCount?: number;
  range?: { from: string; to: string };
  periodA?: { from: string; to: string };
  periodB?: { from: string; to: string };
};

export function ToolBadge({
  name,
  state,
  input,
  output,
  error,
}: {
  name: string;
  state: string;
  input: unknown;
  output?: unknown;
  error?: string;
}) {
  const done = state === "output-available";
  const failed = state === "output-error";
  const o = (output ?? {}) as Output;
  const dates = o.periodA
    ? `${o.periodA.from} to ${o.periodA.to}, against ${o.periodB!.from} to ${o.periodB!.to}`
    : o.range
      ? `${o.range.from} to ${o.range.to}`
      : "";
  const status = failed
    ? "Failed"
    : done
      ? [o.rowCount != null ? `${o.rowCount} rows` : "Done", dates].filter(Boolean).join(", ")
      : "Working";
  return (
    <details className="max-w-full rounded-2xl bg-white/5 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
        {failed ? (
          <TriangleAlert className="text-fault size-3.5 shrink-0" aria-hidden="true" />
        ) : done ? (
          <Check className="text-good size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <LoaderCircle
            className="text-signal size-3.5 shrink-0 motion-safe:animate-spin"
            aria-hidden="true"
          />
        )}
        <span className="font-semibold">{TOOL_LABELS[name] ?? name}</span>
        <span className="min-w-0 truncate opacity-60">{status}</span>
      </summary>
      <pre className="max-h-48 overflow-auto px-3 pb-2 whitespace-pre-wrap opacity-80">
        {JSON.stringify(input, null, 2)}
      </pre>
      {error && <p className="text-fault px-3 pb-2">{error}</p>}
    </details>
  );
}
