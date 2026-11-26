"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireContext, type AppContext } from "@/lib/auth/session";
import { getDb, type Db } from "@/lib/db/client";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import { recostPlant } from "@/lib/tariffs/recost";

const done = (page: string, key: "saved" | "problem", message: string): never => {
  revalidatePath("/", "layout");
  redirect(`/settings/${page}?${key}=${encodeURIComponent(message)}`);
};

const audit = (tx: Db, app: AppContext, action: string, input: object) =>
  tx
    .insert(s.aiToolLogs)
    .values({ orgId: app.orgId, userId: app.userId, tool: `admin:${action}`, input, isAdminAction: true });

const validTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export async function saveOrg(form: FormData) {
  const app = await requireContext("org:settings");
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(120),
      timezone: z.string().refine(validTimeZone),
      currency: z.literal("INR"),
      emissionFactor: z.coerce.number().min(0).max(2),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) done("org", "problem", "Check the values: time zone must be like Asia/Kolkata.");
  await withOrg(app.orgId, async (tx) => {
    await tx.update(s.organizations).set(parsed.data!).where(eq(s.organizations.id, app.orgId));
    await audit(tx, app, "org", parsed.data!);
  });
  done("org", "saved", "Organisation saved.");
}

export async function saveTone(form: FormData) {
  const app = await requireContext("ai:settings");
  const aiTone = z.enum(["professional", "balanced", "playful"]).parse(form.get("tone"));
  await withOrg(app.orgId, async (tx) => {
    await tx.update(s.organizations).set({ aiTone }).where(eq(s.organizations.id, app.orgId));
    await audit(tx, app, "ai_tone", { aiTone });
  });
  done("ai", "saved", "Tone saved.");
}

// Users are global rows, so these run on the owner connection and check the org themselves.
const member = z.object({ email: z.email().transform((e) => e.toLowerCase()), role: z.enum(s.ROLES) });

export async function addMember(form: FormData) {
  const app = await requireContext("users:manage");
  const parsed = member.safeParse(Object.fromEntries(form));
  if (!parsed.success) done("users", "problem", "Enter a valid email and role.");
  const { email, role } = parsed.data!;
  if (role === "owner" && app.role !== "owner") done("users", "problem", "Only an owner can add an owner.");
  const db = getDb();
  await db.insert(s.users).values({ email }).onConflictDoNothing();
  const [user] = await db.select().from(s.users).where(eq(s.users.email, email));
  const added = await db
    .insert(s.memberships)
    .values({ userId: user.id, orgId: app.orgId, role })
    .onConflictDoNothing()
    .returning();
  await withOrg(app.orgId, (tx) => audit(tx, app, "add_member", { email, role }));
  done(
    "users",
    added.length ? "saved" : "problem",
    added.length ? `${email} can now sign in.` : "That person is already a member.",
  );
}

export async function changeMember(form: FormData) {
  const app = await requireContext("users:manage");
  const userId = z.uuid().parse(form.get("userId"));
  const next = z.enum([...s.ROLES, "remove"]).parse(form.get("role"));
  const db = getDb();
  const members = await db.select().from(s.memberships).where(eq(s.memberships.orgId, app.orgId));
  const target = members.find((m) => m.userId === userId);
  if (!target) done("users", "problem", "No such member.");
  if ((target!.role === "owner" || next === "owner") && app.role !== "owner")
    done("users", "problem", "Only an owner can change owners.");
  if (
    target!.role === "owner" &&
    next !== "owner" &&
    members.filter((m) => m.role === "owner").length === 1
  ) {
    done("users", "problem", "An organisation needs at least one owner.");
  }
  const where = and(eq(s.memberships.orgId, app.orgId), eq(s.memberships.userId, userId));
  if (next === "remove") await db.delete(s.memberships).where(where);
  else await db.update(s.memberships).set({ role: next }).where(where);
  await withOrg(app.orgId, (tx) => audit(tx, app, "change_member", { userId, next }));
  done("users", "saved", next === "remove" ? "Member removed." : "Role updated.");
}

const hourTime = z.string().regex(/^([01]\d|2[0-3]):00$/);

export async function saveTariff(form: FormData) {
  const app = await requireContext("tariffs:edit");
  const parsed = z
    .object({
      id: z.uuid(),
      energyRate: z.coerce.number().positive().max(100),
      demandCharge: z.coerce.number().min(0).max(5000),
      contractDemandKva: z.coerce.number().positive().max(1_000_000),
      fixedMonthly: z.coerce.number().min(0),
    })
    .safeParse(Object.fromEntries(form));
  const slabs = z
    .array(
      z
        .object({ from: hourTime, to: hourTime, multiplier: z.coerce.number().min(0).max(5) })
        .refine((x) => x.from !== x.to),
    )
    .safeParse(
      [0, 1, 2, 3, 4, 5]
        .map((i) => ({
          from: form.get(`from${i}`),
          to: form.get(`to${i}`),
          multiplier: form.get(`mult${i}`),
        }))
        .filter((x) => x.from || x.to || x.multiplier),
    );
  if (!parsed.success || !slabs.success)
    done("tariffs", "problem", "Check the values. Slab times must be on the hour.");
  const { id, ...values } = parsed.data!;
  await withOrg(app.orgId, async (tx) => {
    const [tariff] = await tx
      .update(s.tariffs)
      .set({ ...values, todSlabs: slabs.data! })
      .where(eq(s.tariffs.id, id))
      .returning();
    if (!tariff) return;
    await recostPlant(tx, tariff.plantId, values.energyRate, slabs.data!, app.org.timezone);
    await audit(tx, app, "tariff", { id, ...values, slabs: slabs.data });
  });
  done("tariffs", "saved", "Tariff saved and energy costs recalculated.");
}
