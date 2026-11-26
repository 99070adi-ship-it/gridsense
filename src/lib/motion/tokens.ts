/** ARCHITECTURE.md §7A. Use only these. */
export const ease = {
  cinematic: [0.65, 0, 0.35, 1], // camera moves, dive in / pull back
  out: [0.16, 1, 0.3, 1], // cards entering
  in: [0.7, 0, 0.84, 0], // cards leaving
} as const satisfies Record<string, readonly [number, number, number, number]>;
export const dur = { micro: 0.15, card: 0.35, panel: 0.5, camera: 1.1, chapter: 1.4 };
export const spring = { lift: { stiffness: 380, damping: 30 }, drag: { stiffness: 260, damping: 26 } };
