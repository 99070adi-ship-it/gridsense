"use client";

/** Zooms from the clicked tile to the destination (§7A). Transform and opacity only. */
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { dur, ease } from "@/lib/motion/tokens";

export function DiveLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const [from, setFrom] = useState<DOMRect | null>(null);

  useEffect(() => setFrom(null), [pathname]);
  useEffect(() => {
    if (!from) return;
    // Escape skips the flight; the timeout guarantees the overlay never traps the user.
    const done = () => setFrom(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && done();
    const timer = setTimeout(done, 2500);
    window.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", key);
    };
  }, [from]);

  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (reduced || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    setFrom(e.currentTarget.getBoundingClientRect());
    router.push(href);
  }

  return (
    <>
      <Link href={href} className={className} onClick={onClick}>
        {children}
      </Link>
      {from &&
        createPortal(
          <motion.div
            aria-hidden="true"
            className="bg-card-cream pointer-events-none fixed z-50 origin-top-left rounded-2xl"
            style={{ left: from.left, top: from.top, width: from.width, height: from.height }}
            initial={{ opacity: 0.9, x: 0, y: 0, scaleX: 1, scaleY: 1 }}
            animate={{
              opacity: 0,
              x: -from.left,
              y: -from.top,
              scaleX: window.innerWidth / from.width,
              scaleY: window.innerHeight / from.height,
            }}
            transition={{ duration: dur.camera * 0.6, ease: ease.cinematic }}
          />,
          document.body,
        )}
    </>
  );
}
