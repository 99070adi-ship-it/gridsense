"use server";

import { del } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { analyticsCtx } from "@/lib/analytics/server";
import { requireContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import { ImportError, importDataset } from "@/lib/ingest/importRows";
import { TARGETS, type TargetKey } from "@/lib/ingest/mapColumns";

export async function importAction(formData: FormData) {
  const app = await requireContext("uploads:manage");
  const id = z.uuid().parse(formData.get("id"));
  const target = z.enum(Object.keys(TARGETS) as [TargetKey]).parse(formData.get("target"));
  const mapping = Object.fromEntries(
    TARGETS[target].fields
      .map((f) => [f.key, String(formData.get(`map_${f.key}`) ?? "")])
      .filter(([, v]) => v),
  );
  let message: string;
  let ok = false;
  try {
    const imported = await withOrg(app.orgId, (tx) =>
      importDataset(tx, analyticsCtx(app), id, target, mapping),
    );
    message = `Imported ${imported} rows into ${TARGETS[target].label}.`;
    ok = true;
  } catch (error) {
    if (!(error instanceof ImportError)) console.error(error);
    message = error instanceof ImportError ? error.message : "The import failed and nothing was changed.";
  }
  revalidatePath("/uploads");
  redirect(
    `/uploads/${id}?target=${target}&${ok ? "done" : "problem"}=${encodeURIComponent(message.slice(0, 600))}`,
  );
}

export async function deleteAction(formData: FormData) {
  const app = await requireContext("uploads:manage");
  const id = z.uuid().parse(formData.get("id"));
  const [removed] = await withOrg(app.orgId, (tx) =>
    tx.delete(s.datasets).where(eq(s.datasets.id, id)).returning(),
  );
  if (removed?.blobUrl) await del(removed.blobUrl).catch((e) => console.error("blob delete failed", e));
  revalidatePath("/uploads");
  redirect("/uploads");
}
