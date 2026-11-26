"use client";

/**
 * Owns the "camera": which machine is focused, synced to ?focus=machine:<id> so Back
 * pulls out again. Chooses the 3D twin or the lite floor plan.
 */
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openMachine } from "@/components/machine/MachineOpener";
import { ActionPills } from "@/components/motion/ActionPills";
import { ChapterCard } from "@/components/motion/ChapterCard";
import { PassCard } from "@/components/motion/PassCard";
import type { Snapshot } from "@/lib/analytics/snapshots";
import { delta } from "@/lib/analytics/comparePeriods";
import { format } from "@/lib/format";
import { FloorPlan2D } from "./FloorPlan2D";
import { computeLayout, stateTone, STATE_LABEL } from "./layout";

const FactoryTwin = dynamic(() => import("./FactoryTwin"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm opacity-60">Building the floor…</p>,
});

export const FOCUS_EVENT = "gridsense:focus";
const KEY = "gs-stage-mode";

function capable() {
  if ((navigator.hardwareConcurrency ?? 8) <= 4) return false;
  return Boolean(document.createElement("canvas").getContext("webgl2"));
}

export function SpatialStage({ machines: initial }: { machines: Snapshot[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [live, setLive] = useState(initial);
  const [mode, setMode] = useState<"2d" | "3d">("2d");

  useEffect(() => setLive(initial), [initial]);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    setMode(saved === "2d" || !capable() ? "2d" : "3d");
  }, []);
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      const res = await fetch("/api/machines/live").catch(() => null);
      if (!res?.ok) return;
      const { machines } = (await res.json()) as { machines: Snapshot[] };
      setLive((old) => old.map((m) => machines.find((x) => x.id === m.id) ?? m));
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  const [, focusParam] = (params.get("focus") ?? "").split(":");
  const focused = live.find((m) => m.id === focusParam);
  const plants = useMemo(
    () => [...new Map(live.map((m) => [m.plantId, m.plant]))].sort((a, b) => b[1].localeCompare(a[1])),
    [live],
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const plantId = focused?.plantId ?? (plants.some(([id]) => id === chosen) ? chosen : plants[0]?.[0]);
  const layout = useMemo(() => computeLayout(live.filter((m) => m.plantId === plantId)), [live, plantId]);

  const focus = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(params);
      if (id) next.set("focus", `machine:${id}`);
      else next.delete("focus");
      router.push(`${pathname}?${next}`, { scroll: false });
    },
    [params, pathname, router],
  );

  const index = focused ? layout.machines.findIndex((m) => m.id === focused.id) : -1;
  const neighbour = useCallback(
    (step: number) => layout.machines[(index + step + layout.machines.length) % layout.machines.length],
    [layout, index],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!focused || (e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "Escape") focus(null);
      if (e.key === "ArrowRight") focus(neighbour(1).id);
      if (e.key === "ArrowLeft") focus(neighbour(-1).id);
    };
    const external = (e: Event) => focus((e as CustomEvent<string>).detail);
    window.addEventListener("keydown", key);
    window.addEventListener(FOCUS_EVENT, external);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener(FOCUS_EVENT, external);
    };
  }, [focused, focus, neighbour]);

  const choose = (next: "2d" | "3d") => {
    setMode(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {}
  };

  if (!live.length) return null;
  const lane = focused?.line ?? "Utilities";
  const stage = { layout, focusId: focused?.id ?? null, onFocus: focus };

  return (
    <section aria-label="Factory floor" className="rounded-3xl border border-white/10">
      <div className="flex flex-wrap items-center gap-2 p-3 text-sm">
        {plants.map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === plantId}
            onClick={() => (setChosen(id), focus(null))}
            className={`rounded-full px-3 py-1 ${id === plantId ? "bg-signal text-ink" : "border border-white/20"}`}
          >
            {name}
          </button>
        ))}
        {focused && (
          <button
            type="button"
            onClick={() => focus(null)}
            className="rounded-full border border-white/20 px-3 py-1"
          >
            Pull back (Esc)
          </button>
        )}
        <button
          type="button"
          onClick={() => choose(mode === "3d" ? "2d" : "3d")}
          className="ml-auto text-xs underline underline-offset-4"
        >
          {mode === "3d" ? "Lite mode" : "3D mode"}
        </button>
      </div>
      <div className="relative h-[31rem] overflow-hidden rounded-b-3xl">
        {mode === "3d" ? <FactoryTwin {...stage} onSlow={() => setMode("2d")} /> : <FloorPlan2D {...stage} />}
        {focused && (
          <>
            <ChapterCard
              index={layout.lanes.findIndex((l) => l.key === lane) + 1}
              total={layout.lanes.length}
              eyebrow="Line"
              title={lane}
              subtitle={focused.name}
            />
            <div className="absolute inset-x-2 bottom-2 z-20 max-h-[90%] overflow-auto sm:inset-x-auto sm:right-3 sm:w-80">
              <PassCard
                variant="machine"
                id={focused.type.replace("_", " ")}
                title={focused.name}
                figure={format(focused.kwNow, "kw")}
                figureLabel={`as of ${focused.asOf ?? "no data"}`}
                facts={[
                  { label: `kWh on ${focused.day ?? "—"}`, value: format(focused.kwhToday, "number") },
                  { label: "Energy ₹", value: format(focused.costToday, "inr") },
                  {
                    label: "vs last year",
                    value: format(delta(focused.kwhToday, focused.kwhLastYear).percent, "percent"),
                  },
                  { label: "Rated", value: format(focused.ratedKw, "kw") },
                ]}
                status={{ tone: stateTone(focused.state), label: STATE_LABEL[focused.state] }}
              >
                <div className="mt-3">
                  <ActionPills
                    actions={[
                      {
                        kind: "primary",
                        label: "Open machine",
                        href: `/machines/${focused.id}`,
                        onClick: (e) => openMachine(e, { ...focused, href: `/machines/${focused.id}` }),
                      },
                      { kind: "ask-ai", label: "Ask AI", prompt: `How is ${focused.name} doing this week?` },
                      {
                        kind: "ghost",
                        label: `${neighbour(1).name} →`,
                        href: `${pathname}?focus=machine:${neighbour(1).id}`,
                      },
                    ]}
                  />
                </div>
              </PassCard>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
