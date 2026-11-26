import type { ReactNode } from "react";
import { CountUp } from "@/components/motion/CountUp";
import type { Delta } from "@/lib/analytics/comparePeriods";
import { format, type Format } from "@/lib/format";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`bg-card-cream text-ink min-w-0 rounded-3xl p-4 shadow-lg ${className}`}>
      {children}
    </section>
  );
}

export function PageHeader({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-heading text-2xl font-bold">{title}</h1>
        {note && <p className="text-sm opacity-60">{note}</p>}
      </div>
      {children}
    </header>
  );
}

/** For energy and cost a fall is good; pass higherIsBetter for output. */
export function DeltaText({
  delta,
  label,
  higherIsBetter = false,
}: {
  delta: Delta;
  label: string;
  higherIsBetter?: boolean;
}) {
  if (delta.percent === null) return <p className="text-ink/50 text-xs">No comparison {label}</p>;
  const good = delta.percent === 0 ? null : delta.percent > 0 === higherIsBetter;
  return (
    <p className="text-xs">
      <span className={`font-semibold ${good === null ? "" : good ? "text-[#1c7a47]" : "text-[#b42a30]"}`}>
        {delta.percent > 0 ? "▲" : delta.percent < 0 ? "▼" : "■"} {format(Math.abs(delta.percent), "number")}%
      </span>{" "}
      <span className="text-ink/60">{label}</span>
    </p>
  );
}

export function Kpi({
  label,
  value,
  kind,
  children,
}: {
  label: string;
  value: number | null;
  kind: Format;
  children?: ReactNode;
}) {
  return (
    <Card className="h-full">
      <p className="text-ink/60 text-xs font-medium">{label}</p>
      <p className="font-heading my-1 text-2xl font-bold tabular-nums">
        <CountUp value={value} kind={kind} />
      </p>
      {children}
    </Card>
  );
}
