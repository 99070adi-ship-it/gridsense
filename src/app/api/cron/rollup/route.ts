import { today } from "@/lib/analytics/context";
import { rollupRange } from "@/lib/analytics/rollupService";
import { addDays } from "@/lib/analytics/timeRanges";
import { cronJob } from "@/lib/cron";

export const maxDuration = 300;

/** Rebuilds the last 48 hours (§8.4). */
export const GET = (request: Request) =>
  cronJob(request, (tx, ctx) => rollupRange(tx, ctx, { from: addDays(today(ctx), -2), to: today(ctx) }));
