"use client";

import { motion, useReducedMotion } from "motion/react";
import { Children, type ReactNode } from "react";
import { dur, ease } from "@/lib/motion/tokens";

export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <div className={className}>
      {Children.map(children, (child, i) => (
        <motion.div
          initial={{ opacity: 0, y: reduced ? 0 : 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: dur.card, ease: ease.out, delay: reduced ? 0 : Math.min(i * 0.05, 0.4) }}
          className="min-w-0"
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
