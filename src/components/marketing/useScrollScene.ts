"use client";

/**
 * One ScrollTrigger scene per section. GSAP is loaded after paint, and never at all for
 * reduced motion: the static markup is the complete page, animation only adds to it.
 */
import { useLayoutEffect, type RefObject } from "react";
import type { gsap as Gsap } from "gsap";

export function useScrollScene(
  ref: RefObject<HTMLElement | null>,
  build: (gsap: typeof Gsap, root: HTMLElement) => void,
) {
  // Layout effect: pinning moves DOM nodes, which must be put back before React removes them.
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let context: gsap.Context | undefined;
    let cancelled = false;
    void Promise.all([import("gsap"), import("gsap/ScrollTrigger")]).then(([{ gsap }, { ScrollTrigger }]) => {
      const root = ref.current;
      if (cancelled || !root) return;
      gsap.registerPlugin(ScrollTrigger);
      context = gsap.context(() => build(gsap, root), root);
    });
    return () => {
      cancelled = true;
      context?.revert();
    };
    // Scenes are built once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
