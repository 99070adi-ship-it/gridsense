import { NextResponse } from "next/server";
import { machineSnapshots } from "@/lib/analytics/snapshots";
import { analyticsCtx } from "@/lib/analytics/server";
import { getContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";

export const dynamic = "force-dynamic";

/** Polled by the factory stage every 30 s. */
export async function GET() {
  const app = await getContext();
  if (!app) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const machines = await withOrg(app.orgId, (tx) => machineSnapshots(tx, analyticsCtx(app)));
  return NextResponse.json({ machines });
}
