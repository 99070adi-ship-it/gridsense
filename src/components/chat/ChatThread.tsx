"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import {
  ArrowUp,
  Check,
  Copy,
  Factory,
  Grid3x3,
  IndianRupee,
  Laugh,
  RotateCcw,
  Scale,
  Square,
  TrendingUp,
  Zap,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FOCUS_EVENT } from "@/components/twin/SpatialStage";
import { cleanReply } from "@/lib/ai/cleanReply";
import { dur, ease, spring } from "@/lib/motion/tokens";
import { AnalystPulse } from "./AnalystPulse";
import { MessageParts } from "./MessageParts";
import { TOOL_LABELS } from "./ToolBadge";

const SUGGESTIONS = [
  {
    icon: Scale,
    title: "Compare with last year",
    text: "Compare this month with the same month last year, per unit produced",
  },
  { icon: Zap, title: "Find idle waste", text: "Which 5 machines waste the most energy idling?" },
  { icon: TrendingUp, title: "Explain a demand spike", text: "Why was our max demand so high last Tuesday?" },
  { icon: IndianRupee, title: "Test a saving", text: "How much would we save running the furnace at night?" },
  {
    icon: Grid3x3,
    title: "Map a machine's week",
    text: "Show kWh by hour and weekday as a heatmap for Compressor 3",
  },
  { icon: Laugh, title: "Lighten the shift", text: "Tell me a joke about compressors" },
];

const textOf = (m: UIMessage) => m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");

/** What the analyst is doing right now, with a clock: answers can take a minute or two. */
function Working({ message }: { message?: UIMessage }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const tool = message?.parts.findLast((p) => p.type.startsWith("tool-"))?.type.slice(5);
  return (
    <div className="flex items-center gap-3 text-sm">
      <AnalystPulse busy />
      <span role="status">{(tool && TOOL_LABELS[tool]) || "Thinking it through"}</span>
      <span className="tabular-nums opacity-50" aria-hidden="true">
        {seconds}s
      </span>
    </div>
  );
}

function ReplyTools({ message, onRetry }: { message: UIMessage; onRetry?: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = cleanReply(textOf(message));
  const style = "flex items-center gap-1.5 rounded-full px-2.5 py-1 hover:bg-white/10";
  return (
    <div className="flex gap-1 text-xs opacity-60 focus-within:opacity-100 hover:opacity-100">
      {text && (
        <button
          type="button"
          className={style}
          onClick={async () => {
            await navigator.clipboard?.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      )}
      {onRetry && (
        <button type="button" className={style} onClick={onRetry}>
          <RotateCcw className="size-3.5" />
          Ask again
        </button>
      )}
    </div>
  );
}

export function ChatThread({
  threadId,
  initial = [],
  pending,
  onPendingSent,
}: {
  threadId: string;
  initial?: UIMessage[];
  pending?: string | null;
  onPendingSent?: () => void;
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const path = useRef(pathname);
  path.current = search ? `${pathname}?${search}` : pathname;
  const [input, setInput] = useState("");
  const typing = useRef(false);
  typing.current = input.length > 0;

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => ({
          body: {
            threadId: id,
            text: messages
              .at(-1)!
              .parts.map((p) => (p.type === "text" ? p.text : ""))
              .join(""),
            path: path.current.slice(0, 300),
          },
        }),
      }),
    [],
  );
  const { messages, sendMessage, status, error, stop } = useChat({
    id: threadId,
    messages: initial,
    transport,
  });
  const busy = status === "submitted" || status === "streaming";

  const ask = useCallback(
    (text: string) => {
      if (!text.trim() || busy) return;
      void sendMessage({ text: text.trim() });
    },
    [busy, sendMessage],
  );

  useEffect(() => {
    if (!pending || busy) return;
    ask(pending);
    onPendingSent?.();
  }, [pending, busy, ask, onPendingSent]);

  // The analyst may move the factory view, but never while the user is typing.
  const moved = useRef(new Set<string>(initial.map((m) => m.id)));
  useEffect(() => {
    const last = messages.at(-1);
    if (!last || last.role !== "assistant" || moved.current.has(last.id) || typing.current) return;
    for (const part of last.parts) {
      if (part.type !== "tool-focus_view") continue;
      const call = part as { state: string; output?: { target: { type: string; id: string } } };
      if (call.state === "output-available" && call.output?.target.type === "machine") {
        moved.current.add(last.id);
        window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: call.output.target.id }));
      }
    }
  }, [messages]);

  // Follow the answer as it grows, unless the reader has scrolled up to look at something.
  const log = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  useEffect(() => {
    const box = log.current;
    if (box && following.current) box.scrollTop = box.scrollHeight;
  }, [messages, status]);

  const field = useRef<HTMLTextAreaElement>(null);
  const reduced = useReducedMotion();
  const send = () => {
    if (busy || !input.trim()) return;
    following.current = true;
    ask(input);
    setInput("");
    if (field.current) field.current.style.height = "";
  };
  const last = messages.at(-1);
  const lastQuestion = messages.findLast((m) => m.role === "user");

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <div
        ref={log}
        onScroll={(e) => {
          const box = e.currentTarget;
          following.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
        }}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4"
        aria-live="polite"
      >
        {messages.length === 0 && (
          <div className="flex min-h-full flex-col justify-center py-4">
            <AnalystPulse className="size-16" />
            <h2 className="font-heading mt-4 text-2xl font-bold @lg:text-3xl">What should we look at?</h2>
            <p className="mt-1 max-w-md text-sm opacity-60">
              Ask about your factory, or anything else. I advise; I never switch machines.
            </p>
            <ul className="mt-5 grid gap-2 @lg:grid-cols-2">
              {SUGGESTIONS.map(({ icon: Icon, title, text }, i) => (
                <motion.li
                  key={text}
                  initial={{ opacity: 0, y: reduced ? 0 : 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduced ? 0 : i * 0.05, duration: dur.card, ease: ease.out }}
                >
                  <motion.button
                    type="button"
                    onClick={() => ask(text)}
                    whileHover={reduced ? undefined : { y: -3 }}
                    whileTap={reduced ? undefined : { scale: 0.98 }}
                    transition={{ type: "spring", ...spring.lift }}
                    className="group hover:border-signal/70 flex h-full w-full items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left hover:bg-white/[0.08]"
                  >
                    <span className="bg-signal/15 text-signal group-hover:bg-signal group-hover:text-ink rounded-xl p-2">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{title}</span>
                      <span className="mt-0.5 block text-xs opacity-60">{text}</span>
                    </span>
                  </motion.button>
                </motion.li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => {
          if (m.role === "user") return <MessageParts key={m.id} message={m} onAsk={ask} />;
          const streaming = busy && m === last;
          return (
            <div key={m.id} className="flex gap-3">
              <span className="mt-0.5 hidden @lg:block">
                <Factory className="text-signal size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-2">
                <MessageParts message={m} onAsk={ask} />
                {!streaming && (
                  <ReplyTools
                    message={m}
                    onRetry={m === last && lastQuestion ? () => ask(textOf(lastQuestion)) : undefined}
                  />
                )}
              </div>
            </div>
          );
        })}
        {busy && <Working message={last?.role === "assistant" ? last : undefined} />}
        {error && (
          <p role="alert" className="bg-fault/20 rounded-2xl p-3 text-sm">
            {error.message || "Something went wrong."}
          </p>
        )}
      </div>
      <div className="h-0.5 overflow-hidden">{busy && <div className="energy-line h-full w-1/3" />}</div>
      <form
        className="p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="focus-within:border-signal/70 flex items-end gap-2 rounded-3xl border border-white/15 bg-white/[0.06] p-2 pl-4 shadow-2xl focus-within:shadow-[0_0_32px_-8px_var(--color-signal)]">
          <label className="sr-only" htmlFor={`ask-${threadId}`}>
            Message the analyst
          </label>
          <textarea
            ref={field}
            id={`ask-${threadId}`}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              send();
            }}
            maxLength={4000}
            placeholder="Ask anything…"
            className="max-h-40 min-w-0 flex-1 resize-none self-center bg-transparent py-1.5 text-sm outline-none"
          />
          {busy ? (
            <button
              type="button"
              onClick={stop}
              aria-label="Stop"
              className="flex size-9 shrink-0 items-center justify-center rounded-full border border-white/30"
            >
              <Square className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              aria-label="Send"
              disabled={!input.trim()}
              className="bg-signal text-ink flex size-9 shrink-0 items-center justify-center rounded-full disabled:bg-white/10 disabled:text-white/40"
            >
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
        <p className="mt-1.5 px-3 text-[11px] opacity-40">
          Enter sends, Shift+Enter adds a line. Check important figures before acting.
        </p>
      </form>
    </div>
  );
}
