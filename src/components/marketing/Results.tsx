"use client";

import { useRef, type ReactNode } from "react";
import { FactoryScene } from "./FactoryScene";
import { useScrollScene } from "./useScrollScene";

export function Results({ cta }: { cta: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useScrollScene(ref, (gsap) => {
    gsap.from("[data-calm]", {
      scale: 2,
      ease: "none",
      scrollTrigger: { trigger: ref.current, start: "top bottom", end: "top 20%", scrub: true },
    });
    gsap.from("[data-after]", {
      scaleX: 1.18,
      transformOrigin: "left",
      scrollTrigger: { trigger: "[data-bars]", start: "top 85%", end: "top 45%", scrub: true },
    });
    gsap.from("[data-stat]", {
      opacity: 0,
      y: 30,
      stagger: 0.15,
      scrollTrigger: { trigger: "[data-stats]", start: "top 85%" },
    });
  });
  return (
    <section ref={ref} className="overflow-hidden px-4 py-24 text-center">
      <div data-calm className="mx-auto max-w-3xl">
        <FactoryScene calm />
      </div>
      <h2 className="font-heading mt-8 text-3xl font-bold">The same plant, running cool</h2>
      <div data-stats className="mx-auto mt-6 grid max-w-3xl gap-3 sm:grid-cols-3">
        {[
          ["8–15%", "typical target for energy reduction"],
          ["Months", "typical payback horizon for low-cost fixes"],
          ["0", "machines switched by the AI: it only advises"],
        ].map(([figure, label]) => (
          <p data-stat key={label} className="bg-card-cream text-ink rounded-3xl p-5">
            <span className="font-heading text-signal block text-4xl font-bold">{figure}</span>
            <span className="text-sm">{label}</span>
          </p>
        ))}
      </div>
      <p className="mt-2 text-xs opacity-60">
        Targets, not guarantees. Results depend on your plant and what your team changes.
      </p>
      <div data-bars className="mx-auto mt-8 max-w-xl space-y-2 text-left text-sm">
        <p>Before</p>
        <div className="h-4 rounded-full bg-white/30" />
        <p>After (target)</p>
        <div data-after className="bg-good h-4 w-[85%] rounded-full" />
      </div>
      <div className="mt-12 flex justify-center">{cta}</div>
    </section>
  );
}
