"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import Markdown from "react-markdown";
import type { UIMessage } from "ai";
import { Card } from "@/components/app/ui";
import { ChartRenderer } from "@/components/charts/ChartRenderer";
import { DataTable, type Column, type TableRow } from "@/components/charts/DataTable";
import { PassCard } from "@/components/motion/PassCard";
import type { ChartSpec } from "@/lib/ai/chartSpec";
import { cleanReply } from "@/lib/ai/cleanReply";
import { dur, ease } from "@/lib/motion/tokens";
import { ToolBadge } from "./ToolBadge";

type Insight = {
  headline: string;
  figure: string;
  unit: string;
  delta?: string;
  deltaLabel?: string;
  facts: { label: string; value: string }[];
  tone: "good" | "bad" | "neutral";
  joke?: string;
};
type Actions = {
  actions: { label: string; kind: "ask-ai" | "navigate" | "compare" | "draft"; payload: string }[];
};

function downloadCsv(title: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  // Leading = + - @ would run as a formula in a spreadsheet.
  const cell = (v: unknown) => {
    let text = v == null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [keys.map(cell).join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join(
    "\n",
  );
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: `${title.replace(/[^\w-]+/g, "_").slice(0, 60)}.csv`,
  });
  a.click();
  URL.revokeObjectURL(url);
}

const SWITCHABLE: ChartSpec["type"][] = [
  "line",
  "area",
  "bar",
  "grouped_bar",
  "stacked_bar",
  "horizontal_bar",
  "pie",
];

function ChartCard({ spec }: { spec: ChartSpec }) {
  const [type, setType] = useState(spec.type);
  return (
    <Card>
      <ChartRenderer spec={{ ...spec, type }} height={280} />
      <div className="mt-2 flex flex-wrap gap-3 text-xs">
        {SWITCHABLE.includes(spec.type) && (
          <label>
            Chart type{" "}
            <select
              value={type}
              onChange={(e) => setType(e.target.value as ChartSpec["type"])}
              className="border-ink/20 rounded-lg border bg-white px-1"
            >
              {SWITCHABLE.map((t) => (
                <option key={t} value={t}>
                  {t.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="underline" onClick={() => downloadCsv(spec.title, spec.data ?? [])}>
          Download CSV
        </button>
      </div>
    </Card>
  );
}

export function MessageParts({ message, onAsk }: { message: UIMessage; onAsk: (text: string) => void }) {
  const reduced = useReducedMotion();
  if (message.role === "user") {
    return (
      <p className="bg-signal text-ink ml-auto w-fit max-w-[85%] rounded-3xl rounded-br-md px-4 py-2 text-sm whitespace-pre-wrap">
        {message.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
      </p>
    );
  }

  const enter = {
    initial: { opacity: 0, y: reduced ? 0 : 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: dur.card, ease: ease.out },
  };

  return (
    <div className="space-y-2">
      {message.parts.map((part, i) => {
        if (part.type === "text") {
          const text = cleanReply(part.text);
          if (!text) return null;
          return (
            <div key={i} className="prose-chat text-sm">
              {/* No images: a crafted image URL could carry data off the page. */}
              <Markdown
                disallowedElements={["img"]}
                components={{
                  a: ({ href, children }) => (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
                      {children}
                    </a>
                  ),
                }}
              >
                {text}
              </Markdown>
            </div>
          );
        }
        if (!part.type.startsWith("tool-")) return null;
        const call = part as {
          type: string;
          state: string;
          input?: unknown;
          output?: unknown;
          errorText?: string;
        };
        const name = call.type.slice(5);
        const isDisplay = [
          "render_chart",
          "render_table",
          "render_insight",
          "suggest_actions",
          "focus_view",
        ].includes(name);

        if (!isDisplay)
          return (
            <ToolBadge
              key={i}
              name={name}
              state={call.state}
              input={call.input}
              output={call.output}
              error={call.errorText}
            />
          );
        if (call.state !== "output-available") return null;

        if (name === "render_chart") {
          return (
            <motion.div key={i} {...enter}>
              <ChartCard spec={call.output as ChartSpec} />
            </motion.div>
          );
        }
        if (name === "render_table") {
          const t = call.output as { title: string; columns: Column[]; rows: TableRow[] };
          return (
            <motion.div key={i} {...enter}>
              <Card>
                <h3 className="font-heading font-bold">{t.title}</h3>
                <DataTable columns={t.columns} rows={t.rows} />
                <button
                  type="button"
                  className="mt-2 text-xs underline"
                  onClick={() => downloadCsv(t.title, t.rows)}
                >
                  Download CSV
                </button>
              </Card>
            </motion.div>
          );
        }
        if (name === "render_insight") {
          const x = call.output as Insight;
          return (
            <motion.div key={i} {...enter}>
              <PassCard
                variant="insight"
                title={x.headline}
                figure={x.figure}
                figureLabel={[x.unit, x.delta && `${x.delta} ${x.deltaLabel ?? ""}`]
                  .filter(Boolean)
                  .join(" · ")}
                facts={x.facts}
                status={{
                  tone: x.tone,
                  label:
                    x.tone === "good"
                      ? "Good news"
                      : x.tone === "bad"
                        ? "Needs attention"
                        : "For information",
                }}
              />
              {x.joke && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.75 }}
                  transition={{ delay: reduced ? 0 : 0.9, duration: dur.panel }}
                  className="mt-1 px-2 text-sm italic"
                >
                  {x.joke}
                </motion.p>
              )}
            </motion.div>
          );
        }
        if (name === "suggest_actions") {
          return (
            <motion.ul key={i} {...enter} className="flex flex-wrap gap-2">
              {(call.output as Actions).actions.map((a) => (
                <li key={a.label}>
                  {a.kind === "navigate" ? (
                    <Link
                      href={a.payload}
                      className="bg-signal text-ink inline-block rounded-full px-3 py-1.5 text-xs font-semibold"
                    >
                      {a.label}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAsk(a.payload)}
                      className="rounded-full border border-current/30 px-3 py-1.5 text-xs font-semibold"
                    >
                      {a.label}
                    </button>
                  )}
                </li>
              ))}
            </motion.ul>
          );
        }
        const view = call.output as { href: string };
        return (
          <Link key={i} href={view.href} className="inline-block text-xs underline underline-offset-4">
            Show on screen →
          </Link>
        );
      })}
    </div>
  );
}
