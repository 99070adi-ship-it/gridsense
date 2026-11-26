import type { Snapshot } from "@/lib/analytics/snapshots";
import { delta } from "@/lib/analytics/comparePeriods";
import { format } from "@/lib/format";
import { stateTone, STATE_LABEL } from "./layout";

const DOT = { good: "bg-good", bad: "bg-fault", neutral: "bg-ink/40" };

export function Peek({ machine: m }: { machine: Snapshot }) {
  const yoy = delta(m.kwhToday, m.kwhLastYear);
  return (
    <>
      <p className="font-heading font-bold">{m.name}</p>
      <p className="flex items-center gap-1.5 text-xs">
        <span className={`size-2 rounded-full ${DOT[stateTone(m.state)]}`} />
        {STATE_LABEL[m.state]} · {format(m.kwNow, "kw")}
      </p>
      <p className="mt-1 text-xs">
        {m.day}: {format(m.kwhToday, "kwh")} · {format(m.costToday, "inr")}
      </p>
      <p className="text-ink/60 text-xs">vs same day last year: {format(yoy.percent, "percent")}</p>
    </>
  );
}
