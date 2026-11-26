"use client";

/** Prev/next with arrow keys and swipe; Escape pulls back to the overview (§7A). */
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { dur, ease } from "@/lib/motion/tokens";

type Neighbour = { href: string; label: string };
const withDir = (href: string, dir: "next" | "prev") => `${href}${href.includes("?") ? "&" : "?"}dir=${dir}`;

export function TravelNav({
  prev,
  next,
  overview,
  children,
}: {
  prev?: Neighbour;
  next?: Neighbour;
  overview: Neighbour;
  children: ReactNode;
}) {
  const router = useRouter();
  const dir = useSearchParams().get("dir");
  const reduced = useReducedMotion();

  useEffect(() => {
    const go = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowRight" && next) router.push(withDir(next.href, "next"));
      if (e.key === "ArrowLeft" && prev) router.push(withDir(prev.href, "prev"));
      if (e.key === "Escape") router.push(overview.href);
    };
    let startX = 0;
    const down = (e: TouchEvent) => (startX = e.touches[0].clientX);
    const up = (e: TouchEvent) => {
      if ((e.target as HTMLElement).closest("canvas, table")) return; // charts and tables pan
      const dx = e.changedTouches[0].clientX - startX;
      if (dx < -80 && next) router.push(withDir(next.href, "next"));
      if (dx > 80 && prev) router.push(withDir(prev.href, "prev"));
    };
    window.addEventListener("keydown", go);
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchend", up);
    return () => {
      window.removeEventListener("keydown", go);
      window.removeEventListener("touchstart", down);
      window.removeEventListener("touchend", up);
    };
  }, [router, prev, next, overview]);

  const offset = reduced || !dir ? 0 : dir === "next" ? 60 : -60;
  return (
    <div>
      <nav aria-label="Travel" className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href={overview.href} className="underline underline-offset-4">
          ← {overview.label}
        </Link>
        <span className="flex gap-3">
          {prev && <Link href={withDir(prev.href, "prev")}>‹ {prev.label}</Link>}
          {next && <Link href={withDir(next.href, "next")}>{next.label} ›</Link>}
        </span>
      </nav>
      <motion.div
        key={overview.href + (next?.href ?? "") + (prev?.href ?? "")}
        initial={{ opacity: 0, x: offset }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: dur.panel, ease: ease.out }}
      >
        {children}
      </motion.div>
    </div>
  );
}
