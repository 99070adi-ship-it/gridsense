/** Tools and the chat loop, with a scripted model. A real model is not exercised here. */
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { desc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NotFound, runChat, threadMessages } from "@/lib/ai/runChat";
import { createTools, type ToolContext } from "@/lib/ai/tools";
import { getCatalog } from "@/lib/analytics/catalog";
import { runReadonlySql } from "@/lib/analytics/sqlRunner";
import { createPglite, type DbHandle } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import { rateLimit } from "@/lib/rateLimit";
import { ORG_ID, seedId } from "../scripts/seed/factory";
import { seed } from "../scripts/seed/seed";

const NOW = new Date("2026-11-26T06:00:00Z");
const OTHER = seedId("other-org");
let handle: DbHandle;

const base = (orgId = ORG_ID, userId = seedId("user:demo")): Omit<ToolContext, "catalog" | "threadId"> => ({
  orgId,
  userId,
  role: "manager",
  tone: "balanced",
  timezone: "Asia/Kolkata",
  emissionFactor: 0.71,
  now: NOW,
  db: handle.db,
  readonly: { db: handle.db, ownLogin: false },
});

async function toolsFor(orgId = ORG_ID) {
  const ctx = base(orgId);
  const catalog = await withOrg(orgId, (tx) => getCatalog(tx, ctx), handle.db);
  return createTools({ ...ctx, catalog });
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call = <T = any>(tool: { execute?: unknown }, input: unknown) =>
  (tool.execute as (i: unknown, o: unknown) => Promise<T>)(input, { toolCallId: "t", messages: [] });

beforeAll(async () => {
  handle = createPglite();
  await runMigrations(handle.db, false);
  await seed(handle.db, { now: NOW, from: "2026-10-01" });
  await handle.db.insert(s.organizations).values({ id: OTHER, name: "Other Co" });
}, 300_000);
afterAll(() => handle.close());

describe("tools", () => {
  it("query, then chart by dataRef", async () => {
    const tools = await toolsFor();
    const out = await call(tools.query_metrics, {
      metrics: ["idle_kwh"],
      groupBy: ["machine"],
      range: { preset: "last_month" },
      orderBy: { metric: "idle_kwh" },
      limit: 3,
    });
    expect(out.rows[0].machine).toBe("Compressor 3");
    const chart = await call(tools.render_chart, {
      type: "horizontal_bar",
      title: "Idle",
      x: { key: "machine" },
      series: [{ name: "Idle", key: "idle_kwh" }],
      dataRef: out.dataRef,
    });
    expect(chart.data).toHaveLength(3);
    await expect(
      call(tools.render_chart, {
        type: "bar",
        title: "x",
        series: [{ name: "y", key: "nope" }],
        dataRef: out.dataRef,
      }),
    ).rejects.toThrow(/not in the data/);
    await expect(
      call(tools.render_chart, {
        type: "bar",
        title: "x",
        series: [{ name: "y", key: "a" }],
        dataRef: "r9_x",
      }),
    ).rejects.toThrow(/Unknown dataRef/);
  });

  it("accepts names in simulate_savings and filters", async () => {
    const tools = await toolsFor();
    const out = await call(tools.simulate_savings, {
      range: { preset: "last_month" },
      scenario: {
        type: "shift_load",
        machines: ["furnace"],
        fromWindow: { from: "18:00", to: "22:00" },
        toWindow: { from: "22:00", to: "02:00" },
      },
    });
    expect(out.savingInr).toBeGreaterThan(0);
    await expect(
      call(tools.query_metrics, {
        metrics: ["kwh"],
        range: { preset: "today" },
        filters: { machines: ["Reactor 9"] },
      }),
    ).rejects.toThrow(/Unknown machine/);
  });

  it("focus_view resolves a name to an in-app link", async () => {
    const out = await call((await toolsFor()).focus_view, { target: { type: "machine", id: "CNC-07" } });
    expect(out.href).toBe(`/machines?focus=machine:${seedId("machine:cnc7")}`);
  });

  it("drops navigation to anywhere outside the app", async () => {
    const out = await call((await toolsFor()).suggest_actions, {
      actions: [
        { label: "a", kind: "navigate", payload: "https://evil.example" },
        { label: "b", kind: "navigate", payload: "//evil.example" },
        { label: "c", kind: "navigate", payload: "/costs" },
      ],
    });
    expect(out.actions.map((a: { label: string }) => a.label)).toEqual(["c"]);
  });

  it("removes jokes in professional tone", async () => {
    const ctx = { ...base(), tone: "professional" as const };
    const catalog = await withOrg(ORG_ID, (tx) => getCatalog(tx, ctx), handle.db);
    const out = await call(createTools({ ...ctx, catalog }).render_insight, {
      headline: "h",
      figure: "1",
      unit: "kWh",
      facts: [],
      tone: "neutral",
      joke: "ha",
    });
    expect(out.joke).toBeUndefined();
  });

  it("gives another organisation nothing, through tools or SQL", async () => {
    const mine = await toolsFor();
    const theirs = await toolsFor(OTHER);
    const range = { preset: "last_month" };
    expect((await call(theirs.query_metrics, { metrics: ["kwh"], range })).rowCount).toBe(0);
    expect((await call(theirs.query_crm, { groupBy: "customer" })).rowCount).toBe(0);
    expect((await call(theirs.cost_breakdown, { range })).rowCount).toBe(0);
    expect((await call(theirs.find_anomalies, { kind: "idle", range })).findings).toEqual([]);
    expect(
      (await call(theirs.run_readonly_sql, { sql: "select * from v_machines", purpose: "t" })).rowCount,
    ).toBe(0);
    expect(
      (await call(mine.run_readonly_sql, { sql: "select * from v_machines", purpose: "t" })).rowCount,
    ).toBe(24);
    // Naming the other org's machine does not help.
    await expect(
      call(theirs.query_metrics, {
        metrics: ["kwh"],
        range,
        filters: { machines: [seedId("machine:cnc7")] },
      }),
    ).rejects.toThrow();
  });

  it("enforces read-only and the role even if the screen were bypassed", async () => {
    await expect(runReadonlySql(handle.db, ORG_ID, "select * from machines")).rejects.toThrow(
      /Only these views/,
    );
  });

  it("logs every call, including failures", async () => {
    const logs = await withOrg(
      ORG_ID,
      (tx) => tx.select().from(s.aiToolLogs).orderBy(desc(s.aiToolLogs.createdAt)),
      handle.db,
    );
    expect(logs.some((l) => l.error)).toBe(true);
    expect(logs.some((l) => l.tool === "query_metrics" && l.rowCount === 3)).toBe(true);
  });
});

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};
const step = (chunks: object[], reason: "stop" | "tool-calls") => ({
  stream: simulateReadableStream({
    chunks: [
      { type: "stream-start", warnings: [] },
      ...chunks,
      { type: "finish", finishReason: { unified: reason, raw: undefined }, usage },
    ] as never[],
    initialDelayInMs: null,
    chunkDelayInMs: null,
  }),
});
const text = (value: string) => [
  { type: "text-start", id: "a" },
  { type: "text-delta", id: "a", delta: value },
  { type: "text-end", id: "a" },
];

function scripted() {
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async () =>
      ++n % 2 === 1
        ? step(
            [
              {
                type: "tool-call",
                toolCallId: `c${n}`,
                toolName: "find_anomalies",
                input: JSON.stringify({ kind: "idle", range: { preset: "last_month" } }),
              },
            ],
            "tool-calls",
          )
        : step(text("Compressor 3 idles the most."), "stop"),
  });
}

describe("chat turn", () => {
  const threadId = seedId("thread:1");
  const turn = (model: MockLanguageModelV4, message: string, extra: object = {}) =>
    runChat({ base: base(), orgName: "Shakti", userName: "Demo", threadId, text: message, model, ...extra });

  it("runs the tool loop, streams and persists both sides", async () => {
    const model = scripted();
    const response = await turn(model, "Which machines idle the most?", {
      path: `/machines/${seedId("machine:cnc7")}`,
      title: async () => "Idle machines",
    });
    const body = await response.text();
    expect(body).toContain("tool-output-available");
    expect(body).toContain("Compressor 3 idles the most.");

    const system = JSON.stringify(model.doStreamCalls[0].prompt[0]);
    expect(system).toContain("GridSense Analyst");
    expect(system).toContain("The machine page for CNC-07");
    expect(model.doStreamCalls[0].temperature).toBe(0.2);

    await expect
      .poll(async () => (await threadMessages(handle.db, ORG_ID, base().userId, threadId)).length)
      .toBe(2);
    await expect
      .poll(
        async () =>
          (
            await withOrg(
              ORG_ID,
              (tx) => tx.select().from(s.chatThreads).where(eq(s.chatThreads.id, threadId)),
              handle.db,
            )
          )[0].title,
      )
      .toBe("Idle machines");
  });

  it("replays stored history on the next turn", async () => {
    const model = scripted();
    await (await turn(model, "And last week?")).text();
    const roles = model.doStreamCalls[0].prompt.map((m) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "tool", "assistant", "user"]);
  });

  it("hides a conversation from other users and other organisations", async () => {
    await expect(
      runChat({
        base: base(ORG_ID, seedId("user:owner")),
        orgName: "S",
        userName: "O",
        threadId,
        text: "hi",
        model: scripted(),
      }),
    ).rejects.toThrow(NotFound);
    expect(await threadMessages(handle.db, ORG_ID, seedId("user:owner"), threadId)).toEqual([]);
    expect(await threadMessages(handle.db, OTHER, base().userId, threadId)).toEqual([]);
  });

  it("rate limits", async () => {
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit("k", 3, 3600, handle.db));
    expect(results).toEqual([true, true, true, false]);
  });
});
