"use client";

import { useRef } from "react";
import { useScrollScene } from "./useScrollScene";

const QUESTION = "Compare this November with last November for Line 2, per unit";
const REPLY = "Line 2 used about 11% less energy per unit than last November.";

export function ChatPreview() {
  const ref = useRef<HTMLElement>(null);
  useScrollScene(ref, (gsap, root) => {
    const question = root.querySelector<HTMLElement>("[data-question]")!;
    const reply = root.querySelector<HTMLElement>("[data-reply]")!;
    const typed = { q: 0, r: 0 };
    const write = () => {
      question.textContent = QUESTION.slice(0, Math.round(typed.q));
      reply.textContent = REPLY.slice(0, Math.round(typed.r));
    };
    gsap
      .timeline({ scrollTrigger: { trigger: root, start: "top 70%", end: "center 35%", scrub: true } })
      .fromTo(typed, { q: 0, r: 0 }, { q: QUESTION.length, duration: 1, onUpdate: write })
      .to(typed, { r: REPLY.length, duration: 1, onUpdate: write })
      .from("[data-bar]", { scaleY: 0, transformOrigin: "bottom", stagger: 0.2, duration: 0.6 })
      .from("[data-joke]", { opacity: 0, y: 10, duration: 0.4 });
  });
  return (
    <section ref={ref} className="px-4 py-24">
      <h2 className="font-heading mb-6 text-center text-3xl font-bold">
        Ask it like you would ask a colleague
      </h2>
      <div className="mx-auto max-w-xl space-y-3 rounded-3xl border border-white/15 p-4">
        <p className="bg-signal text-ink ml-auto w-fit max-w-[85%] rounded-3xl px-4 py-2 text-sm">
          <span className="sr-only">{QUESTION}</span>
          <span data-question aria-hidden="true">
            {QUESTION}
          </span>
        </p>
        <p className="min-h-10 text-sm">
          <span className="sr-only">{REPLY}</span>
          <span data-reply aria-hidden="true">
            {REPLY}
          </span>
        </p>
        <div className="bg-card-cream text-ink rounded-2xl p-4">
          <p className="text-xs font-semibold">kWh per unit, 1–25 November (demo data)</p>
          <svg
            viewBox="0 0 200 110"
            role="img"
            aria-label="Bar chart: 0.91 last year, 0.81 this year"
            className="mx-auto w-64"
          >
            <rect data-bar x="40" y="9" width="45" height="81" fill="#9c8f84" rx="4" />
            <rect data-bar x="115" y="18" width="45" height="72" fill="#ff6a13" rx="4" />
            <text x="62" y="104" textAnchor="middle" fontSize="10">
              2025 · 0.91
            </text>
            <text x="137" y="104" textAnchor="middle" fontSize="10">
              2026 · 0.81
            </text>
          </svg>
        </div>
        <p data-joke className="text-sm italic opacity-80">
          Line 2 got leaner. Compressor 3 still thinks weekends are optional.
        </p>
      </div>
    </section>
  );
}
