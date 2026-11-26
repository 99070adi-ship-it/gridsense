"use client";

import { motion, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ASK_EVENT } from "@/components/motion/ActionPills";
import { dur, ease } from "@/lib/motion/tokens";
import { AnalystPulse } from "./AnalystPulse";
import { ChatThread } from "./ChatThread";

/** On every app page except /chat, which is the full-screen version. */
export function ChatDock() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const reduced = useReducedMotion();
  const full = pathname === "/chat";

  const show = useCallback(() => {
    setThread((t) => t ?? crypto.randomUUID());
    setOpen(true);
  }, []);

  useEffect(() => {
    if (full) return;
    const ask = (e: Event) => {
      setPending((e as CustomEvent<string>).detail);
      show();
    };
    window.addEventListener(ASK_EVENT, ask);
    return () => window.removeEventListener(ASK_EVENT, ask);
  }, [full, show]);

  const sent = useCallback(() => setPending(null), []);
  if (full) return null;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={show}
          className="bg-signal text-ink fixed right-4 bottom-4 z-30 flex items-center gap-2.5 rounded-full py-2 pr-5 pl-2 text-sm font-bold shadow-[0_8px_40px_-8px_var(--color-signal)] transition-transform hover:scale-105 motion-reduce:transform-none"
        >
          <AnalystPulse className="size-8" />
          Ask the analyst
        </button>
      )}
      {thread && (
        // Kept mounted when closed so the conversation survives.
        <motion.aside
          aria-label="Analyst chat"
          className={`bg-night text-card-cream fixed top-0 right-0 bottom-0 z-30 flex w-full flex-col border-l border-white/15 shadow-2xl sm:w-[26rem] ${open ? "" : "invisible"}`}
          initial={{ x: reduced ? 0 : "100%", opacity: 0 }}
          animate={{ x: open || reduced ? 0 : "100%", opacity: open ? 1 : 0 }}
          transition={{ duration: dur.panel, ease: ease.out }}
        >
          <header className="flex items-center justify-between border-b border-white/10 p-3">
            <h2 className="font-heading flex items-center gap-2 font-bold">
              <AnalystPulse className="size-7" />
              GridSense Analyst
            </h2>
            <span className="flex gap-3 text-xs">
              <button type="button" onClick={() => setThread(crypto.randomUUID())}>
                New chat
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                Close
              </button>
            </span>
          </header>
          <div className="min-h-0 flex-1">
            <ChatThread key={thread} threadId={thread} pending={pending} onPendingSent={sent} />
          </div>
        </motion.aside>
      )}
    </>
  );
}
