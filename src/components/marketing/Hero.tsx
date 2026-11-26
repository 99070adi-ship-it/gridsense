"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FactoryScene } from "./FactoryScene";
import { useScrollScene } from "./useScrollScene";

/** Illustrative: roughly the demo factory's idle spend per second. */
const RUPEES_PER_SECOND = 0.31;

function WasteCounter() {
  const [rupees, setRupees] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setRupees(((Date.now() - started) / 1000) * RUPEES_PER_SECOND), 500);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="text-sm">
      <span className="font-heading text-signal text-2xl font-bold tabular-nums">₹{rupees.toFixed(2)}</span>{" "}
      idled away since you opened this page
      <span className="block text-xs opacity-60">Illustrative, based on a fictional demo factory.</span>
    </p>
  );
}

export function Hero({ cta }: { cta: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useScrollScene(ref, (gsap) => {
    gsap.to("[data-scene]", {
      scale: 1.8,
      yPercent: 8,
      ease: "none",
      scrollTrigger: { trigger: ref.current, start: "top top", end: "bottom top", scrub: true },
    });
    gsap.to("[data-copy]", {
      yPercent: -30,
      opacity: 0,
      ease: "none",
      scrollTrigger: { trigger: ref.current, start: "top top", end: "60% top", scrub: true },
    });
  });
  return (
    <section
      ref={ref}
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 pt-20"
    >
      <div data-copy className="relative z-10 max-w-3xl text-center">
        <h1 className="font-heading text-4xl font-bold sm:text-6xl">
          Your machines are talking. Are you listening?
        </h1>
        <p className="mx-auto mt-4 max-w-xl opacity-80">
          GridSense shows factories where energy and money are going, machine by machine, and what to do about
          it.
        </p>
        <div className="mt-6 flex justify-center">{cta}</div>
        <div className="mt-6">
          <WasteCounter />
        </div>
      </div>
      <div data-scene className="mt-8 w-full max-w-3xl origin-center">
        <FactoryScene />
      </div>
    </section>
  );
}
