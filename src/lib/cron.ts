import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { Ctx } from "@/lib/analytics/context";
import { getDb, type Db } from "@/lib/db/client";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";

/** Vercel Cron sends "Authorization: Bearer $CRON_SECRET". No secret set means no access. */
function authorised(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return Boolean(secret) && given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** Runs a job once per organisation, each inside its own RLS scope. */
export async function cronJob(request: Request, job: (tx: Db, ctx: Ctx) => Promise<number>) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const orgs = await getDb().select().from(s.organizations);
  const results = [];
  for (const org of orgs) {
    const ctx: Ctx = { orgId: org.id, timezone: org.timezone, emissionFactor: org.emissionFactor };
    try {
      results.push({ org: org.id, written: await withOrg(org.id, (tx) => job(tx, ctx)) });
    } catch (error) {
      console.error("cron failed", org.id, error);
      results.push({ org: org.id, error: true });
    }
  }
  return NextResponse.json({ results }, { status: results.some((r) => "error" in r) ? 500 : 200 });
}
