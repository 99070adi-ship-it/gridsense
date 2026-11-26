/** One lane per line, utilities last. Stored machines.layout wins; otherwise auto-grid. */
import type { Snapshot } from "@/lib/analytics/snapshots";

export const SPACING = { x: 6, z: 7 };

export type Placed = Snapshot & { x: number; z: number; rot: number };
export type Lane = { key: string; name: string; z: number };

export function computeLayout(machines: Snapshot[]) {
  const names = [...new Set(machines.map((m) => m.line ?? "Utilities"))].sort(
    (a, b) => Number(a === "Utilities") - Number(b === "Utilities") || a.localeCompare(b),
  );
  const lanes: Lane[] = names.map((name, i) => ({ key: name, name, z: i * SPACING.z }));
  const used = new Map<string, number>();
  const placed: Placed[] = machines.map((m) => {
    const lane = m.line ?? "Utilities";
    const n = used.get(lane) ?? 0;
    used.set(lane, n + 1);
    const auto = { x: n * SPACING.x, z: lanes.find((l) => l.key === lane)!.z, rot: 0 };
    return { ...m, ...(m.layout ?? auto) };
  });
  return {
    machines: placed,
    lanes,
    width: Math.max(...placed.map((m) => m.x), 0) + SPACING.x,
    depth: Math.max(...placed.map((m) => m.z), 0) + SPACING.z,
  };
}

export const STATE_LABEL = { running: "Running", idle: "Idle", off: "Off", fault: "Fault" } as const;
export const stateTone = (s: Snapshot["state"]) =>
  (s === "fault" ? "bad" : s === "running" ? "good" : "neutral") as "bad" | "good" | "neutral";

/** Cool to hot by load; amber for idle, red for fault. */
export function glow(m: Snapshot) {
  if (m.state === "fault") return "#e5484d";
  if (m.state === "idle") return "#f5a623";
  if (m.state === "off") return "#4a423b";
  const t = Math.min(1, m.kwNow / Math.max(m.ratedKw, 1));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(80, 255)}, ${mix(130, 106)}, ${mix(170, 19)})`;
}
