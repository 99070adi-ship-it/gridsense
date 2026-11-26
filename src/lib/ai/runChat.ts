/** The chat turn itself, with the model injected so tests can drive it. */
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  type LanguageModel,
  type UIMessage,
} from "ai";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getCatalog } from "@/lib/analytics/catalog";
import { rows } from "@/lib/analytics/context";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import { buildSystemPrompt } from "./systemPrompt";
import { createTools, type ToolContext } from "./tools";

const HISTORY = 30;

export class NotFound extends Error {}

export type ChatTurn = {
  base: Omit<ToolContext, "catalog" | "threadId">;
  orgName: string;
  userName: string;
  threadId: string;
  text: string;
  path?: string;
  model: LanguageModel;
  /** Runs after the first exchange; used to title the thread. */
  title?: (firstMessage: string) => Promise<string>;
};

/** Describes the page for "this machine" questions. Only known ids are looked up. */
function describePage(path: string | undefined, catalog: ToolContext["catalog"]) {
  if (!path) return undefined;
  const [, section, id] = path.split("?")[0].split("/");
  const machine = section === "machines" ? catalog.machines.find((m) => m.id === id) : undefined;
  const focus = path.match(/focus=machine:([0-9a-f-]{36})/)?.[1];
  const focused = focus ? catalog.machines.find((m) => m.id === focus) : undefined;
  if (machine || focused)
    return `The machine page for ${(machine ?? focused)!.name}. "This machine" means that one.`;
  const params = new URLSearchParams(path.split("?")[1] ?? "");
  const range = ["range", "from", "to"].flatMap((k) =>
    params.get(k) ? [`${k}=${params.get(k)!.slice(0, 20)}`] : [],
  );
  return /^[a-z]{1,20}$/.test(section ?? "") ? `The ${section} page. ${range.join(" ")}`.trim() : undefined;
}

export async function runChat(turn: ChatTurn) {
  const { base, threadId } = turn;
  const { orgId, userId, db } = base;
  const run = <T>(fn: Parameters<typeof withOrg<T>>[1]) => withOrg(orgId, fn, db);

  const { history, catalog, isNew } = await run(async (tx) => {
    const [thread] = await tx.select().from(s.chatThreads).where(eq(s.chatThreads.id, threadId));
    if (thread && thread.userId !== userId) throw new NotFound("No such conversation.");
    if (!thread)
      await tx.insert(s.chatThreads).values({ id: threadId, orgId, userId, title: turn.text.slice(0, 60) });
    const stored = await tx
      .select()
      .from(s.chatMessages)
      .where(and(eq(s.chatMessages.threadId, threadId)))
      .orderBy(desc(s.chatMessages.createdAt))
      .limit(HISTORY);
    await tx
      .insert(s.chatMessages)
      .values({ orgId, threadId, role: "user", parts: [{ type: "text", text: turn.text }] });
    await tx
      .update(s.chatThreads)
      .set({ updatedAt: sql`now()` })
      .where(eq(s.chatThreads.id, threadId));
    return { history: stored.reverse(), catalog: await getCatalog(tx, base), isNew: !thread };
  });

  // History must start with a user turn.
  const from = history.findIndex((m) => m.role === "user");
  const messages: UIMessage[] = [
    ...(from < 0 ? [] : history.slice(from)).map((m) => ({
      id: m.id,
      role: m.role,
      parts: m.parts as UIMessage["parts"],
    })),
    { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: turn.text }] },
  ];

  const tools = createTools({ ...base, catalog, threadId });
  const result = streamText({
    model: turn.model,
    maxOutputTokens: 16_000,
    // Low, because at the default the model sometimes types a tool call out instead of making it.
    temperature: 0.2,
    instructions: buildSystemPrompt({
      orgName: turn.orgName,
      userName: turn.userName,
      role: base.role,
      tone: base.tone,
      timezone: base.timezone,
      catalog,
      pageContext: describePage(turn.path, catalog),
    }),
    messages: await convertToModelMessages(messages, { tools, ignoreIncompleteToolCalls: true }),
    tools,
    stopWhen: [
      isStepCount(8),
      // Once the next-step buttons are up and something has been said, more steps only repeat it.
      ({ steps }) =>
        Boolean(steps.at(-1)?.toolResults.some((r) => r.toolName === "suggest_actions")) &&
        steps.some((step) => step.text.trim()),
    ],
    onError: ({ error }) => console.error("chat stream error", error),
  });
  // Finish and persist even if the browser goes away.
  void result.consumeStream();

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      originalMessages: messages,
      generateMessageId: () => crypto.randomUUID(),
      // Reasoning is neither shown nor replayed.
      sendReasoning: false,
      onError: () => "The analyst could not finish that answer. Please try again.",
      onEnd: async ({ responseMessage }) => {
        const parts = responseMessage.parts.filter((p) => p.type !== "reasoning");
        if (!parts.length) return;
        await run((tx) => tx.insert(s.chatMessages).values({ orgId, threadId, role: "assistant", parts }));
        if (isNew && turn.title) {
          const title = await turn.title(turn.text).catch(() => null);
          if (title)
            await run((tx) =>
              tx
                .update(s.chatThreads)
                .set({ title: title.slice(0, 80) })
                .where(eq(s.chatThreads.id, threadId)),
            );
        }
      },
    }),
  });
}

export async function listThreads(db: ToolContext["db"], orgId: string, userId: string) {
  return withOrg(
    orgId,
    (tx) =>
      rows<{ id: string; title: string }>(
        tx,
        sql`select id::text, coalesce(title, 'Conversation') as title from chat_threads where user_id = ${userId}::uuid order by updated_at desc limit 30`,
      ),
    db,
  );
}

export async function threadMessages(
  db: ToolContext["db"],
  orgId: string,
  userId: string,
  threadId: string,
): Promise<UIMessage[]> {
  return withOrg(
    orgId,
    async (tx) => {
      const [thread] = await tx
        .select()
        .from(s.chatThreads)
        .where(and(eq(s.chatThreads.id, threadId), eq(s.chatThreads.userId, userId)));
      if (!thread) return [];
      const found = await tx
        .select()
        .from(s.chatMessages)
        .where(eq(s.chatMessages.threadId, threadId))
        .orderBy(asc(s.chatMessages.createdAt));
      return found.map((m) => ({ id: m.id, role: m.role, parts: m.parts as UIMessage["parts"] }));
    },
    db,
  );
}
