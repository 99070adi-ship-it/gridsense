"use client";

/** Hover or keyboard focus shows a small card; it flips sides near the screen edge. */
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { dur, ease, spring } from "@/lib/motion/tokens";

const WIDTH = 220;

export function PeekCard({
  peek,
  children,
  className,
}: {
  peek: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const reduced = useReducedMotion();

  const show = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const fitsRight = r.right + WIDTH + 12 < window.innerWidth;
      const left = fitsRight ? r.right + 8 : Math.max(8, r.left - WIDTH - 8);
      setPosition({ left, top: Math.min(r.top, window.innerHeight - 180) });
    }, 120);
  };
  const hide = () => {
    clearTimeout(timer.current);
    setPosition(null);
  };

  return (
    <motion.div
      ref={ref}
      className={className}
      onPointerEnter={show}
      onPointerLeave={hide}
      onFocus={show}
      onBlur={hide}
      whileHover={reduced ? undefined : { y: -4 }}
      transition={{ type: "spring", ...spring.lift }}
    >
      {children}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {position && (
              <motion.div
                role="tooltip"
                className="bg-card-cream text-ink pointer-events-none fixed z-40 rounded-2xl p-3 text-sm shadow-2xl"
                style={{ ...position, width: WIDTH }}
                initial={{ opacity: 0, y: reduced ? 0 : 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: dur.micro, ease: ease.out }}
              >
                {peek}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </motion.div>
  );
}
