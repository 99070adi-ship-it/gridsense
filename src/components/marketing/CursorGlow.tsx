"use client";

import { useEffect, useRef } from "react";

/** Desktop only (fine pointer), and not for reduced motion. */
export function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
    const move = (e: PointerEvent) => {
      if (ref.current) {
        ref.current.style.opacity = "1";
        ref.current.style.transform = `translate(${e.clientX - 200}px, ${e.clientY - 200}px)`;
      }
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed top-0 left-0 z-10 size-[400px] rounded-full opacity-0"
      style={{ background: "radial-gradient(circle, rgba(255,106,19,0.12), transparent 65%)" }}
    />
  );
}
