"use client";

/**
 * "Open machine": the cabinet unlatches, its doors swing out on the working parts, and the
 * view pushes in while the machine page loads underneath. Lives in the app layout so it
 * survives the route change. Click or Esc skips; reduced motion never sees it.
 */
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { STATE_LABEL } from "@/components/twin/layout";
import type { Snapshot } from "@/lib/analytics/snapshots";
import { format } from "@/lib/format";
import { dur, ease } from "@/lib/motion/tokens";
import { MachineInternals, partsLabel } from "./MachineInternals";

const OPEN_EVENT = "gridsense:open-machine";
/** Set on <html> while opening, so the machine page does not add its own title card on top. */
export const OPENING = "machineOpening";

type Target = Pick<Snapshot, "name" | "type" | "state" | "kwNow" | "line" | "plant"> & { href: string };

/** For the link's onClick. Leaves modified clicks and reduced motion to the ordinary link. */
export function openMachine(e: MouseEvent, target: Target) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  e.preventDefault();
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: target }));
}

const SWING = { delay: 0.65, duration: dur.camera, ease: ease.cinematic };

function Door({ side }: { side: "left" | "right" }) {
  const left = side === "left";
  return (
    <motion.div
      className={`absolute inset-y-0 w-1/2 border border-white/10 bg-gradient-to-b from-[#4a3f37] to-[#2b231e] ${left ? "left-0 origin-left rounded-l-2xl" : "right-0 origin-right rounded-r-2xl"}`}
      initial={{ rotateY: 0 }}
      animate={{ rotateY: left ? -112 : 112 }}
      transition={SWING}
    >
      {/* Vent slots, bolts and the handle by the seam. */}
      <div className="absolute inset-x-[18%] bottom-[14%] space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-night/70 h-1.5 rounded-full" />
        ))}
      </div>
      {["top-3 left-3", "top-3 right-3", "bottom-3 left-3", "bottom-3 right-3"].map((at) => (
        <span key={at} className={`absolute size-2 rounded-full bg-[#8b7d71] ${at}`} />
      ))}
      <motion.span
        className={`bg-signal absolute top-1/2 h-16 w-2 -translate-y-1/2 rounded-full ${left ? "right-3" : "left-3"}`}
        initial={{ rotate: 0 }}
        animate={{ rotate: left ? -90 : 90 }}
        transition={{ delay: 0.3, duration: dur.card, ease: ease.out }}
      />
    </motion.div>
  );
}

function Scene({ target, onSkip }: { target: Target; onSkip: () => void }) {
  return (
    <motion.div
      role="dialog"
      aria-label={`Opening ${target.name}`}
      onClick={onSkip}
      className="bg-night text-card-cream fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center gap-5 overflow-hidden p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: dur.card, ease: ease.out }}
    >
      <motion.header
        className="text-center"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: dur.card, ease: ease.out }}
      >
        <p className="font-heading text-3xl font-bold sm:text-4xl">{target.name}</p>
        <p className="mt-1 text-sm opacity-60">{target.line ?? target.plant}</p>
      </motion.header>

      {/* The camera: holds while the doors open, then pushes into the parts. */}
      <motion.div
        className="relative aspect-[400/290] w-full max-w-xl"
        style={{ perspective: 1400 }}
        initial={{ scale: 0.85 }}
        animate={{ scale: [0.85, 1, 1, 1.9], opacity: [1, 1, 1, 0] }}
        transition={{ duration: 3, times: [0, 0.15, 0.76, 1], ease: ease.cinematic }}
      >
        <div className="absolute inset-0 rounded-2xl border-8 border-[#3a3029] bg-[#120e0b]" />
        <motion.div
          className="absolute inset-6"
          initial={{ opacity: 0.15, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SWING}
        >
          <MachineInternals type={target.type} state={target.state} />
        </motion.div>
        <Door side="left" />
        <Door side="right" />
      </motion.div>

      <motion.div
        className="text-center"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.3, duration: dur.card, ease: ease.out }}
      >
        <p className="text-sm">
          <strong className="font-semibold">{STATE_LABEL[target.state]}</strong>, drawing{" "}
          <strong className="text-signal font-semibold tabular-nums">{format(target.kwNow, "kw")}</strong>
        </p>
        <p className="mt-1 text-xs opacity-60">{partsLabel(target.type)} (illustration)</p>
      </motion.div>
      <p className="absolute bottom-4 text-xs opacity-40">Click or press Esc to skip</p>
    </motion.div>
  );
}

export function MachineOpener() {
  const router = useRouter();
  const pathname = usePathname();
  const [target, setTarget] = useState<Target | null>(null);
  const [played, setPlayed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const close = useCallback(() => {
    clearTimeout(timer.current);
    setTarget(null);
  }, []);

  useEffect(() => {
    const open = (e: Event) => {
      const next = (e as CustomEvent<Target>).detail;
      document.documentElement.dataset[OPENING] = "1";
      setPlayed(false);
      setTarget(next);
      router.push(next.href);
      timer.current = setTimeout(() => setPlayed(true), 2900);
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => {
      window.removeEventListener(OPEN_EVENT, open);
      clearTimeout(timer.current);
    };
  }, [router]);

  // Lift once the film has run and the page is there; never trap the user if it is slow.
  useEffect(() => {
    if (!target || !played) return;
    if (pathname === target.href) return close();
    const giveUp = setTimeout(close, 3000);
    return () => clearTimeout(giveUp);
  }, [target, played, pathname, close]);

  useEffect(() => {
    if (!target) {
      // Cleared a beat later, after the new page has decided about its title card.
      const clear = setTimeout(() => delete document.documentElement.dataset[OPENING], 600);
      return () => clearTimeout(clear);
    }
    // Keys must not travel or pull back the page hidden underneath.
    const key = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [target, close]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>{target && <Scene key={target.href} target={target} onSkip={close} />}</AnimatePresence>,
    document.body,
  );
}
