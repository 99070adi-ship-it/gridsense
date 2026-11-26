"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import type { MouseEvent } from "react";
import { dur, ease } from "@/lib/motion/tokens";

export type Action =
  | { kind: "primary" | "ghost"; label: string; href: string; onClick?: (e: MouseEvent) => void }
  | { kind: "ask-ai"; label: string; prompt: string };

export const ASK_EVENT = "gridsense:ask";
export const askAI = (prompt: string) => window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: prompt }));

const STYLE = {
  primary: "bg-signal text-ink",
  ghost: "border border-current/30",
  "ask-ai": "bg-ink text-card-cream border border-signal",
};

export function ActionPills({ actions }: { actions: Action[] }) {
  const reduced = useReducedMotion();
  return (
    <motion.ul
      initial={{ opacity: 0, y: reduced ? 0 : 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: dur.card, ease: ease.out }}
      className="flex flex-wrap gap-2"
    >
      {actions.map((a) => {
        const cls = `inline-block rounded-full px-4 py-2 text-sm font-semibold ${STYLE[a.kind]}`;
        return (
          <li key={a.label}>
            {a.kind === "ask-ai" ? (
              <button type="button" className={cls} onClick={() => askAI(a.prompt)}>
                {a.label}
              </button>
            ) : (
              <Link className={cls} href={a.href} onClick={a.onClick}>
                {a.label}
              </Link>
            )}
          </li>
        );
      })}
    </motion.ul>
  );
}
