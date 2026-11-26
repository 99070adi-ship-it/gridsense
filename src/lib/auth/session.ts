/**
 * The only source of orgId and role. Both are read from the database on each request,
 * so removing someone takes effect immediately. The cookie only chooses between orgs
 * the user already belongs to.
 */
import "server-only";
import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { auth } from "./config";
import { can, type Permission } from "./permissions";

export const ORG_COOKIE = "gs_org";

export const getContext = cache(async () => {
  const session = await auth();
  const user = session?.user;
  const userId = user?.id;
  if (!userId) return null;

  const memberships = await getDb()
    .select({
      orgId: schema.memberships.orgId,
      role: schema.memberships.role,
      name: schema.organizations.name,
      timezone: schema.organizations.timezone,
      currency: schema.organizations.currency,
      aiTone: schema.organizations.aiTone,
      emissionFactor: schema.organizations.emissionFactor,
    })
    .from(schema.memberships)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.memberships.orgId))
    .where(eq(schema.memberships.userId, userId))
    .orderBy(asc(schema.organizations.name));
  if (memberships.length === 0) return null;

  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const org = memberships.find((m) => m.orgId === wanted) ?? memberships[0];
  return {
    userId,
    userName: user.name ?? user.email ?? "User",
    orgId: org.orgId,
    role: org.role,
    org,
    memberships,
  };
});

export type AppContext = NonNullable<Awaited<ReturnType<typeof getContext>>>;

export async function requireContext(permission?: Permission): Promise<AppContext> {
  const ctx = await getContext();
  if (!ctx) redirect("/sign-in");
  if (permission && !can(ctx.role, permission)) redirect("/dashboard?denied=1");
  return ctx;
}
