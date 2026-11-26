"use client";

/** "02 / 05" title over a blurred scene. Skippable with a click or any key. */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { OPENING } from "@/components/machine/MachineOpener";
import { dur, ease } from "@/lib/motion/tokens";

export function ChapterCard(props: {
  index: number;
  total: number;
  eyebrow: string;
  title: string;
  subtitle?: string;
}) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const pad = (n: number) => String(n).padStart(2, "0");

  useEffect(() => {
    // The cabinet-opening film has just introduced this machine.
    if (reduced || document.documentElement.dataset[OPENING]) return;
    setOpen(true);
    let showing = true;
    const close = () => {
      showing = false;
      setOpen(false);
    };
    // While the card is up, Escape only skips it; it must not also pull back.
    const key = (e: KeyboardEvent) => {
      if (showing && e.key === "Escape") e.stopImmediatePropagation();
      close();
    };
    const timer = setTimeout(close, dur.chapter * 1000);
    window.addEventListener("keydown", key, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key, true);
    };
  }, [props.title, reduced]);

  return (
    <AnimatePresence>
      {open && (
        <motion.button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Skip title card"
          className="bg-night/70 text-card-cream fixed inset-0 z-40 flex cursor-pointer flex-col items-center justify-center backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: dur.card, ease: ease.out }}
        >
          <span className="text-signal text-xs font-semibold tracking-[0.25em] uppercase">
            {props.eyebrow} {pad(props.index)} / {pad(props.total)}
          </span>
          <span className="font-heading mt-2 text-4xl font-bold">{props.title}</span>
          {props.subtitle && <span className="mt-1 text-sm opacity-70">{props.subtitle}</span>}
        </motion.button>
      )}
    </AnimatePresence>
  );
}
