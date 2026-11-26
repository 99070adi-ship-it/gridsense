/** Fixed windows in Upstash when configured, otherwise in Postgres. */
import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { sql } from "drizzle-orm";
import { rows } from "@/lib/analytics/context";
import { getDb, type Db } from "@/lib/db/client";

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  db?: Db,
): Promise<boolean> {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    const limiter = new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
    });
    return (await limiter.limit(key)).success;
  }
  const windowStart = new Date(
    Math.floor(Date.now() / (windowSeconds * 1000)) * windowSeconds * 1000,
  ).toISOString();
  const [row] = await rows<{ count: number }>(
    db ?? getDb(),
    sql`insert into rate_limits (key, window_start, count) values (${key}, ${windowStart}::timestamptz, 1)
        on conflict (key, window_start) do update set count = rate_limits.count + 1 returning count`,
  );
  return row.count <= limit;
}
