import { sql } from "drizzle-orm";
import Link from "next/link";
import { Card, PageHeader } from "@/components/app/ui";
import { ActionPills } from "@/components/motion/ActionPills";
import { PassCard } from "@/components/motion/PassCard";
import { TravelNav } from "@/components/motion/TravelNav";
import { rows } from "@/lib/analytics/context";
import { pageData } from "@/lib/analytics/server";
import { can } from "@/lib/auth/permissions";
import { one, type SearchParams } from "@/lib/filters";
import { format } from "@/lib/format";
import { updateAlert } from "./actions";

type Item = {
  key: string;
  id: string;
  source: "alert" | "event";
  at: string;
  ms: number;
  machineId: string | null;
  machine: string | null;
  severity: string;
  kind: string;
  message: string;
  duration: number | null;
  status: string;
  impact: number | null;
};

export default async function Alerts({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const { app, data } = await pageData(async (tx, ctx) =>
    rows<Item>(
      tx,
      sql`with items as (
            select 'alert' as source, a.id, a.ts, a.machine_id, a.severity, a.rule as kind, a.message, null::int as duration,
              case when a.resolved_at is not null then 'Resolved' when a.acknowledged_at is not null then 'Acknowledged' else 'Open' end as status
            from alerts a
            union all
            select 'event', e.id, e.ts, e.machine_id, 'info', e.kind, coalesce(e.note, e.kind), e.duration_min, 'Logged'
            from events e where e.ts > now() - interval '120 days')
          select i.source || ':' || i.id as key, i.id::text, i.source, to_char(i.ts at time zone ${ctx.timezone}, 'DD Mon YYYY HH24:MI') as at,
            (extract(epoch from i.ts) * 1000)::float8 as ms, i.machine_id::text as "machineId", m.name as machine, i.severity, i.kind,
            i.message, i.duration, i.status,
            -- Energy cost of the machine's average hour that day, over the stoppage.
            case when i.duration is not null then (select (d.cost_inr / 24.0 * i.duration / 60.0)::float8 from energy_daily d
              where d.machine_id = i.machine_id and d.day = (i.ts at time zone ${ctx.timezone})::date) end as impact
          from items i left join machines m on m.id = i.machine_id order by i.ts`,
    ),
  );
  const [, focusId] = (one(params.focus) ?? "").split(":");
  const found = data.findIndex((d) => d.id === focusId);
  const index = found >= 0 ? found : data.length - 1;
  const item = data[index];
  const first = data[0]?.ms ?? 0;
  const span = Math.max((data.at(-1)?.ms ?? 1) - first, 1);
  const href = (i: number) => `/alerts?focus=${data[i].source}:${data[i].id}`;
  const open = data.filter((d) => d.source === "alert" && d.status !== "Resolved").reverse();
  const colour = (d: Item) =>
    d.severity === "critical" ? "bg-fault" : d.source === "alert" ? "bg-signal" : "bg-card-cream/60";

  if (!item) return <PageHeader title="Alerts" note="Nothing has been logged yet." />;

  return (
    <>
      <PageHeader
        title="Alerts and events"
        note="Scroll the track sideways. Arrow keys move between items."
      />
      <div className="overflow-x-auto rounded-3xl border border-white/10 p-3">
        <div className="relative h-16" style={{ width: Math.max(900, data.length * 14) }}>
          <div className="absolute inset-x-0 top-8 h-px bg-white/20" />
          {data.map((d, i) => (
            <Link
              key={d.key}
              href={href(i)}
              scroll={false}
              title={`${d.at} · ${d.machine ?? "Plant"} · ${d.message}`}
              aria-label={`${d.at}, ${d.machine ?? "plant"}: ${d.message}`}
              aria-current={i === index ? "true" : undefined}
              className={`absolute top-8 -translate-1/2 rounded-full ${colour(d)} ${i === index ? "size-5 ring-2 ring-white" : "size-2.5"}`}
              style={{ left: `${1 + ((d.ms - first) / span) * 98}%` }}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <TravelNav
          overview={{ href: "/alerts", label: "Latest" }}
          prev={index > 0 ? { href: href(index - 1), label: "Earlier" } : undefined}
          next={index < data.length - 1 ? { href: href(index + 1), label: "Later" } : undefined}
        >
          <div className="space-y-3">
            <PassCard
              variant="log"
              id={item.kind.replaceAll("_", " ")}
              title={item.machine ?? "Whole plant"}
              figure={item.at.slice(0, 11)}
              figureLabel={item.message}
              facts={[
                { label: "Time", value: item.at.slice(12) },
                { label: "Duration", value: item.duration ? `${item.duration} min` : "—" },
                { label: "Approx. ₹ at that day's rate", value: format(item.impact, "inr") },
                { label: "Severity", value: item.severity },
              ]}
              status={{
                tone: item.status === "Open" ? "bad" : item.status === "Resolved" ? "good" : "neutral",
                label: item.status,
              }}
            />
            {item.source === "alert" && item.status !== "Resolved" && can(app.role, "alerts:manage") && (
              <div className="flex gap-2">
                {(["resolve", ...(item.status === "Open" ? (["acknowledge"] as const) : [])] as const).map(
                  (intent) => (
                    <form key={intent} action={updateAlert}>
                      <input type="hidden" name="id" value={item.id} />
                      <input type="hidden" name="intent" value={intent} />
                      <button
                        className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${intent === "resolve" ? "bg-signal text-ink" : "border border-white/30"}`}
                      >
                        {intent}
                      </button>
                    </form>
                  ),
                )}
              </div>
            )}
            <ActionPills
              actions={[
                {
                  kind: "ask-ai",
                  label: "Explain with AI",
                  prompt: `Explain this ${item.kind} on ${item.machine ?? "the plant"} at ${item.at}: ${item.message}`,
                },
                ...(item.machineId
                  ? [{ kind: "ghost" as const, label: "Open machine", href: `/machines/${item.machineId}` }]
                  : []),
              ]}
            />
          </div>
        </TravelNav>
        <Card className="xl:col-span-2">
          <h2 className="font-heading font-bold">Unresolved alerts</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {open.map((a) => (
              <li key={a.key}>
                <Link href={`/alerts?focus=alert:${a.id}`} scroll={false} className="flex gap-2">
                  <span
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${a.severity === "critical" ? "bg-fault" : "bg-signal"}`}
                  />
                  <span>
                    <strong className="capitalize">{a.severity}</strong> · {a.at} · {a.status}
                    <span className="block">{a.message}</span>
                  </span>
                </Link>
              </li>
            ))}
            {open.length === 0 && <li className="text-ink/60">All clear.</li>}
          </ul>
        </Card>
      </div>
    </>
  );
}
