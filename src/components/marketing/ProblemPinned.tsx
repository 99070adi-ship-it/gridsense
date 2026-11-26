"use client";

import { useRef } from "react";
import { PassCard } from "@/components/motion/PassCard";
import { FactoryScene } from "./FactoryScene";
import { useScrollScene } from "./useScrollScene";

const WASTES = [
  { id: "comp", title: "Compressor 3", problem: "Idle all Sunday", figure: "₹46,000" },
  { id: "furnace", title: "Induction furnace", problem: "Melting in peak hours", figure: "₹1,20,000" },
  { id: "cnc7", title: "CNC-07", problem: "Drawing 18% more than it should", figure: "₹9,000" },
];

/** Pinned X-ray floor; each waste is spotlit in turn, with the whole floor always in view. */
export function ProblemPinned() {
  const ref = useRef<HTMLElement>(null);
  useScrollScene(ref, (gsap, root) => {
    const media = gsap.matchMedia();
    media.add("(min-width: 768px)", () => {
      const cards = gsap.utils.toArray<HTMLElement>("[data-waste]", root);
      const machines = gsap.utils.toArray<SVGGElement>("[data-stage] [data-machine]", root);
      gsap.set(root.querySelector("[data-list]"), {
        position: "absolute",
        right: "4vw",
        top: "50%",
        yPercent: -50,
        width: "20rem",
        display: "grid",
        // One column, so stacked cards get the full width rather than a third of it.
        gridTemplateColumns: "minmax(0, 1fr)",
      });
      gsap.set(cards, { gridArea: "1 / 1", opacity: 0, y: 60 });
      const timeline = gsap.timeline({
        scrollTrigger: { trigger: root, start: "top top", end: "+=400%", pin: true, scrub: 0.5 },
      });
      cards.forEach((card, i) => {
        const w = WASTES[i];
        timeline
          .to(machines, {
            opacity: (_, el: Element) => (el.getAttribute("data-machine") === w.id ? 1 : 0.2),
            scale: (_, el: Element) => (el.getAttribute("data-machine") === w.id ? 1.12 : 1),
            transformOrigin: "50% 50%",
            duration: 1,
            ease: "power2.inOut",
          })
          .fromTo(root.querySelector(`[data-chapter="${i}"]`), { opacity: 0 }, { opacity: 1, duration: 0.25 })
          .to(root.querySelector(`[data-chapter="${i}"]`), { opacity: 0, duration: 0.25 }, "+=0.2")
          .to(card, { opacity: 1, y: 0, duration: 0.4 })
          .to(card, { opacity: 0, y: -60, duration: 0.4 }, "+=0.8");
      });
      timeline.to(machines, { opacity: 1, scale: 1, duration: 1 });
    });
  });

  return (
    <section ref={ref} className="relative min-h-screen overflow-hidden px-4 py-16">
      <h2 className="font-heading relative z-10 text-center text-3xl font-bold">
        Three leaks hiding on one floor
      </h2>
      {/* Room on the right for the 20rem card, which would cover the floor on narrower screens. */}
      <div className="mx-auto mt-6 w-full max-w-4xl md:pr-[22rem] min-[85rem]:pr-40">
        <div data-stage>
          <FactoryScene />
        </div>
      </div>
      {WASTES.map((w, i) => (
        <p
          key={w.id}
          data-chapter={i}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 hidden items-center justify-center text-center opacity-0 md:flex"
        >
          <span className="bg-night/70 rounded-3xl px-8 py-5 backdrop-blur">
            <span className="text-signal block text-xs font-semibold tracking-[0.25em] uppercase">
              Waste 0{i + 1} / 03
            </span>
            <span className="font-heading text-3xl font-bold">{w.problem}</span>
          </span>
        </p>
      ))}
      <div data-list className="mx-auto mt-8 grid max-w-4xl gap-3 md:grid-cols-3">
        {WASTES.map((w) => (
          <div key={w.id} data-waste>
            <PassCard
              variant="machine"
              title={w.title}
              figure={w.figure}
              figureLabel="a month, illustrative"
              facts={[{ label: "What is happening", value: w.problem }]}
              status={{ tone: "bad", label: "Fixable" }}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
