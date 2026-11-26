import Link from "next/link";
import { ChatThread } from "@/components/chat/ChatThread";
import { aiConfigured } from "@/lib/ai/model";
import { listThreads, threadMessages } from "@/lib/ai/runChat";
import { requireContext } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { uuidParam, type SearchParams } from "@/lib/filters";

export default async function Chat({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const app = await requireContext("chat:use");
  const chosen = uuidParam((await searchParams).thread);
  const id = chosen ?? crypto.randomUUID();
  const threads = await listThreads(getDb(), app.orgId, app.userId);
  const initial = chosen ? await threadMessages(getDb(), app.orgId, app.userId, chosen) : [];

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-4">
      <nav aria-label="Conversations" className="hidden w-52 shrink-0 overflow-y-auto text-sm md:block">
        <Link
          href="/chat"
          className="bg-signal text-ink mb-2 block rounded-full px-3 py-1.5 text-center font-semibold"
        >
          New chat
        </Link>
        {threads.map((t) => (
          <Link
            key={t.id}
            href={`/chat?thread=${t.id}`}
            className={`block truncate rounded-xl border-l-2 px-3 py-2 ${t.id === chosen ? "border-signal bg-white/10" : "border-transparent opacity-70 hover:bg-white/5 hover:opacity-100"}`}
          >
            {t.title}
          </Link>
        ))}
      </nav>
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(ellipse_at_50%_115%,rgba(255,106,19,0.16),transparent_60%)]">
        {!aiConfigured() && (
          <p role="status" className="bg-signal/20 m-3 rounded-2xl p-3 text-sm">
            The analyst is not switched on yet: an admin needs to add <code>NVIDIA_API_KEY</code>.
          </p>
        )}
        <div className="mx-auto min-h-0 w-full max-w-3xl flex-1">
          <ChatThread key={id} threadId={id} initial={initial} />
        </div>
      </section>
    </div>
  );
}
