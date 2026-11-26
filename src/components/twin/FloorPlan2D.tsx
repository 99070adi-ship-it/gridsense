"use client";

/** Lite mode: the same layout and the same focus flow as the 3D twin, in plain HTML. */
import { useReducedMotion } from "motion/react";
import { PeekCard } from "@/components/motion/PeekCard";
import { format } from "@/lib/format";
import { dur, ease } from "@/lib/motion/tokens";
import { glow, SPACING, STATE_LABEL, type computeLayout } from "./layout";
import { Peek } from "./Peek";

export type StageProps = {
  layout: ReturnType<typeof computeLayout>;
  focusId: string | null;
  onFocus: (id: string) => void;
};

export function FloorPlan2D({ layout, focusId, onFocus }: StageProps) {
  const reduced = useReducedMotion();
  const { width, depth } = layout;
  const x = (v: number) => ((v + SPACING.x / 2) / width) * 100;
  const z = (v: number) => ((v + SPACING.z / 2) / depth) * 100;
  const focus = layout.machines.find((m) => m.id === focusId);
  const scale = focus ? 2.2 : 1;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          transformOrigin: "0 0",
          transform: focus
            ? `translate(${50 - x(focus.x) * scale}%, ${50 - z(focus.z) * scale}%) scale(${scale})`
            : "none",
          transition: reduced
            ? undefined
            : `transform ${dur.camera}s cubic-bezier(${ease.cinematic.join(",")})`,
        }}
      >
        {layout.lanes.map((lane) => (
          <div
            key={lane.key}
            className="absolute inset-x-1 rounded-xl border border-white/10 bg-white/5"
            style={{ top: `${(lane.z / depth) * 100 + 1}%`, height: `${(SPACING.z / depth) * 100 - 2}%` }}
          >
            <span className="absolute top-0.5 left-2 text-[10px] opacity-60">{lane.name}</span>
          </div>
        ))}
        {layout.machines.map((m) => (
          <div
            key={m.id}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${x(m.x)}%`, top: `${z(m.z)}%` }}
          >
            <PeekCard peek={<Peek machine={m} />}>
              <button
                type="button"
                onClick={() => onFocus(m.id)}
                aria-pressed={focusId === m.id}
                aria-label={`${m.name}, ${STATE_LABEL[m.state]}, ${format(m.kwNow, "kw")}`}
                className={`text-ink flex size-10 items-center justify-center rounded-lg text-[9px] font-bold sm:size-14 sm:text-[10px] ${
                  m.state === "idle" ? "animate-pulse motion-reduce:animate-none" : ""
                } ${focusId === m.id ? "ring-2 ring-white" : ""}`}
                style={{
                  background: glow(m),
                  boxShadow: `0 0 18px ${glow(m)}`,
                  color: m.state === "off" ? "#f6f1ea" : undefined,
                }}
              >
                {m.name.replace("Cooling Tower ", "").replace("Induction ", "").replace("Compressor", "Comp")}
              </button>
            </PeekCard>
          </div>
        ))}
      </div>
    </div>
  );
}
