"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/permissions";
import { requireContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";

export async function updateAlert(formData: FormData) {
  const app = await requireContext();
  if (!can(app.role, "alerts:manage")) throw new Error("Your role cannot change alerts.");
  const id = z.uuid().parse(formData.get("id"));
  const action = z.enum(["acknowledge", "resolve"]).parse(formData.get("intent"));
  await withOrg(app.orgId, (tx) =>
    tx
      .update(s.alerts)
      .set(action === "resolve" ? { resolvedAt: sql`now()` } : { acknowledgedAt: sql`now()` })
      .where(eq(s.alerts.id, id)),
  );
  revalidatePath("/alerts");
  revalidatePath("/dashboard");
}
