import type { Catalog } from "@/lib/analytics/catalog";
import type { Ctx } from "@/lib/analytics/context";
import type { Db } from "@/lib/db/client";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import type { Role } from "@/lib/db/schema";
import { sql } from "drizzle-orm";

/** orgId, userId and role come from the session. No tool takes them as input (§6). */
export type ToolContext = Ctx & {
  userId: string;
  role: Role;
  threadId?: string;
  db: Db;
  readonly: { db: Db; ownLogin: boolean };
  catalog: Catalog;
  tone: "professional" | "balanced" | "playful";
};

export type Row = Record<string, string | number | null>;

const MODEL_ROW_CAP = 500;
const TIMEOUT_MS = 10_000;

/** Full rows stay server-side for charts; the model sees at most 500 with a reference id. */
export function createRowCache() {
  const cache = new Map<string, Row[]>();
  return {
    put(rowsToStore: Row[]) {
      const dataRef = `r${cache.size + 1}_${Math.random().toString(36).slice(2, 7)}`;
      cache.set(dataRef, rowsToStore);
      return {
        dataRef,
        rowCount: rowsToStore.length,
        columns: Object.keys(rowsToStore[0] ?? {}),
        rows: rowsToStore.slice(0, MODEL_ROW_CAP),
        ...(rowsToStore.length > MODEL_ROW_CAP ? { truncated: true } : {}),
      };
    },
    get: (dataRef: string) => cache.get(dataRef),
  };
}

/**
 * One RLS-scoped transaction with a timeout, plus an audit row whatever happens.
 * `ownTransaction` is for run_readonly_sql, which opens its own read-only transaction;
 * nesting it here would hold two connections (and deadlock PGlite).
 */
export async function runTool<T>(
  ctx: ToolContext,
  name: string,
  input: unknown,
  fn: (tx: Db) => Promise<T>,
  count?: (out: T) => number,
  { ownTransaction = false } = {},
) {
  const started = Date.now();
  const log = (rowCount: number | null, error: string | null) =>
    withOrg(
      ctx.orgId,
      (tx) =>
        tx.insert(s.aiToolLogs).values({
          orgId: ctx.orgId,
          userId: ctx.userId,
          threadId: ctx.threadId,
          tool: name,
          input: input as object,
          rowCount,
          durationMs: Date.now() - started,
          error,
        }),
      ctx.db,
    ).catch((e) => console.error("tool log failed", e));

  try {
    const out = ownTransaction
      ? await fn(ctx.db)
      : await withOrg(
          ctx.orgId,
          async (tx) => {
            await tx.execute(sql.raw(`set local statement_timeout = '${TIMEOUT_MS}ms'`));
            return fn(tx);
          },
          ctx.db,
        );
    await log(count ? count(out) : null, null);
    return out;
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    await log(null, raw.slice(0, 500));
    // Driver errors carry the SQL text, which the model and the user do not need.
    throw new Error(
      raw.startsWith("Failed query") ? "The data query failed or timed out. Try a narrower range." : raw,
    );
  }
}
