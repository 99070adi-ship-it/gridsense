"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { format, type Format } from "@/lib/format";
import { dur, ease } from "@/lib/motion/tokens";

/** Server-renders the final value; the count is decoration on top. */
export function CountUp({ value, kind }: { value: number | null; kind: Format }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const node = ref.current;
    if (!node || value === null || reduced) return;
    const controls = animate(0, value, {
      duration: dur.camera,
      ease: ease.out,
      onUpdate: (v) => (node.textContent = format(v, kind)),
    });
    return () => {
      controls.stop();
      node.textContent = format(value, kind);
    };
  }, [value, kind, reduced]);
  return <span ref={ref}>{format(value, kind)}</span>;
}
