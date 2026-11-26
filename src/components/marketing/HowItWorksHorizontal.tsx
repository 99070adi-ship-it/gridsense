"use client";

import { useRef } from "react";
import { useScrollScene } from "./useScrollScene";

const STEPS = [
  {
    title: "Connect",
    text: "Upload meter exports, production sheets and bills. Live gateways come later.",
    art: "⌁",
  },
  {
    title: "Analyse",
    text: "Energy per unit, idle time, demand peaks and tariff-aware cost, per machine.",
    art: "◔",
  },
  {
    title: "Ask",
    text: "Put a question in plain words and get a chart built from your own numbers.",
    art: "✦",
  },
  {
    title: "Save",
    text: "Act on a short list, ranked by rupees. GridSense advises; your team decides.",
    art: "₹",
  },
];

/** Vertical scroll drives a horizontal track; without motion the panels simply stack. */
export function HowItWorksHorizontal() {
  const ref = useRef<HTMLElement>(null);
  useScrollScene(ref, (gsap, root) => {
    gsap.matchMedia().add("(min-width: 768px)", () => {
      const track = root.querySelector<HTMLElement>("[data-track]")!;
      gsap.set(track, { display: "flex", width: "max-content" });
      gsap.set("[data-panel]", { width: "70vw" });
      const distance = () => Math.max(0, track.scrollWidth - window.innerWidth + 32);
      const move = gsap.to(track, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: root,
          start: "top top",
          end: () => `+=${distance()}`,
          pin: true,
          scrub: true,
          invalidateOnRefresh: true,
        },
      });
      gsap.fromTo(
        "[data-progress]",
        { scaleX: 0 },
        {
          scaleX: 1,
          ease: "none",
          scrollTrigger: { trigger: root, start: "top top", end: () => `+=${distance()}`, scrub: true },
        },
      );
      gsap.utils.toArray<HTMLElement>("[data-art]").forEach((art) => {
        gsap.from(art, {
          scale: 0.4,
          rotate: -25,
          opacity: 0.2,
          scrollTrigger: {
            trigger: art,
            containerAnimation: move,
            start: "left 90%",
            end: "center center",
            scrub: true,
          },
        });
      });
    });
  });
  return (
    <section ref={ref} className="min-h-screen overflow-hidden px-4 py-16">
      <div className="h-1 overflow-hidden rounded-full bg-white/10">
        <div data-progress className="bg-signal h-full origin-left" />
      </div>
      <h2 className="font-heading my-6 text-3xl font-bold">How it works</h2>
      <ol data-track className="grid gap-4">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            data-panel
            className="bg-card-cream text-ink flex min-h-[55vh] flex-col justify-between rounded-3xl p-8"
          >
            <p className="text-signal font-semibold">0{i + 1}</p>
            <p data-art aria-hidden="true" className="font-heading text-signal self-center text-8xl">
              {s.art}
            </p>
            <div>
              <h3 className="font-heading text-3xl font-bold">{s.title}</h3>
              <p className="max-w-md">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
