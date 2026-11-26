/** The boarding-pass card (§7A): header strip, one big figure, a fact grid, a tear line. */
import type { ReactNode } from "react";
import { Sparkline } from "@/components/charts/Sparkline";

export type PassCardProps = {
  variant: "machine" | "customer" | "log" | "insight";
  title: string;
  id?: string;
  figure: ReactNode;
  figureLabel?: string;
  facts: { label: string; value: ReactNode }[];
  status?: { tone: "good" | "bad" | "neutral"; label: string };
  spark?: number[];
  children?: ReactNode;
};

const TONE = { good: "bg-good", bad: "bg-fault", neutral: "bg-ink/40" };
const HEADING = {
  machine: "Machine passport",
  customer: "Customer pass",
  log: "Log ticket",
  insight: "Insight",
};

export function PassCard({
  variant,
  title,
  id,
  figure,
  figureLabel,
  facts,
  status,
  spark,
  children,
}: PassCardProps) {
  return (
    <article className="bg-card-cream text-ink overflow-hidden rounded-3xl shadow-xl">
      <header className="bg-signal flex items-center justify-between gap-2 px-5 py-2 text-xs font-semibold">
        <span>{HEADING[variant]}</span>
        {id && <span className="truncate">{id}</span>}
      </header>
      <div className="p-5">
        <h3 className="font-heading text-lg font-bold">{title}</h3>
        <p className="font-heading mt-2 text-4xl font-bold tabular-nums">{figure}</p>
        {figureLabel && <p className="text-ink/60 text-xs">{figureLabel}</p>}
        <dl className="mt-4 grid grid-cols-2 gap-3">
          {facts.map((f) => (
            <div key={f.label} className="min-w-0 only:col-span-2">
              <dt className="text-ink/60 text-xs">{f.label}</dt>
              <dd className="truncate text-sm font-semibold tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
        {(status || spark) && (
          <footer className="border-ink/25 mt-4 flex items-center justify-between gap-3 border-t border-dashed pt-3">
            {status && (
              <span className="flex items-center gap-2 text-sm font-medium">
                <span className={`size-2.5 rounded-full ${TONE[status.tone]}`} aria-hidden="true" />
                {status.label}
              </span>
            )}
            {spark && <Sparkline values={spark} />}
          </footer>
        )}
        {children}
      </div>
    </article>
  );
}
