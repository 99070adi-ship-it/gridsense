/** Session → analytics context → one RLS-scoped transaction. Pages use this. */
import "server-only";
import { requireContext, type AppContext } from "@/lib/auth/session";
import type { Permission } from "@/lib/auth/permissions";
import type { Db } from "@/lib/db/client";
import { withOrg } from "@/lib/db/rls";
import type { Ctx } from "./context";

export const analyticsCtx = (app: AppContext): Ctx => ({
  orgId: app.orgId,
  timezone: app.org.timezone,
  emissionFactor: app.org.emissionFactor,
});

export async function pageData<T>(
  fn: (tx: Db, ctx: Ctx) => Promise<T>,
  permission: Permission = "dashboard:read",
) {
  const app = await requireContext(permission);
  const ctx = analyticsCtx(app);
  const data = await withOrg(app.orgId, (tx) => fn(tx, ctx));
  return { app, ctx, data };
}
