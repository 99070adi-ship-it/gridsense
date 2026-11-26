"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { dur, ease } from "@/lib/motion/tokens";
import { ChatPreview } from "./ChatPreview";
import { CursorGlow } from "./CursorGlow";
import { Hero } from "./Hero";
import { HowItWorksHorizontal } from "./HowItWorksHorizontal";
import { ProblemPinned } from "./ProblemPinned";
import { Results } from "./Results";
import { SignInPanel, type SignInOptions } from "./SignInPanel";
import { SmoothScroll } from "./SmoothScroll";

/** Transparent at the top, solid once scrolled, hidden while scrolling down. */
function Nav({ onStart }: { onStart: () => void }) {
  const [state, setState] = useState({ solid: false, hidden: false });
  const last = useRef(0);
  useEffect(() => {
    const scroll = () => {
      const y = window.scrollY;
      setState({ solid: y > 20, hidden: y > 200 && y > last.current });
      last.current = y;
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  return (
    <header
      className={`fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 py-3 transition-[transform,background-color] duration-300 focus-within:translate-y-0 ${state.solid ? "bg-night/90 backdrop-blur" : ""} ${state.hidden ? "-translate-y-full" : ""}`}
    >
      <span className="font-heading text-lg font-bold">GridSense</span>
      <span className="flex items-center gap-4 text-sm">
        <Link href="/sign-in">Sign in</Link>
        <button
          type="button"
          onClick={onStart}
          className="bg-signal text-ink rounded-full px-4 py-2 font-semibold"
        >
          Get started
        </button>
      </span>
    </header>
  );
}

export function Landing({ options }: { options: SignInOptions }) {
  const [source, setSource] = useState<string | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!source) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setSource(null);
    window.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = "";
    };
  }, [source]);

  // The sheet grows out of whichever button opened it.
  const cta = (id: string) => (
    <motion.button
      type="button"
      layoutId={reduced ? undefined : id}
      onClick={() => setSource(id)}
      className="bg-signal text-ink rounded-full px-8 py-3 font-semibold"
    >
      Get started
    </motion.button>
  );

  return (
    <div className="bg-night text-card-cream">
      <SmoothScroll />
      <CursorGlow />
      <Nav onStart={() => setSource("nav")} />
      <main>
        <Hero cta={cta("hero")} />
        <ProblemPinned />
        <HowItWorksHorizontal />
        <ChatPreview />
        <Results cta={cta("final")} />
      </main>
      <AnimatePresence>
        {source && (
          <motion.div
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-3 backdrop-blur-md sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => e.target === e.currentTarget && setSource(null)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Sign in"
              layoutId={reduced || source === "nav" ? undefined : source}
              initial={reduced ? false : { y: "60%" }}
              animate={{ y: 0 }}
              exit={reduced ? { opacity: 0 } : { y: "100%" }}
              transition={{ duration: dur.panel, ease: ease.out }}
              className="w-full max-w-sm"
            >
              <button
                type="button"
                autoFocus
                onClick={() => setSource(null)}
                className="mb-2 ml-auto block text-sm underline"
              >
                Close
              </button>
              <SignInPanel options={options} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
