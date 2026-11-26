import { del, get } from "@vercel/blob";
import { NextResponse } from "next/server";
import { z } from "zod";
import { can } from "@/lib/auth/permissions";
import { getContext } from "@/lib/auth/session";
import { withOrg } from "@/lib/db/rls";
import { MAX_BYTES } from "@/lib/ingest/limits";
import { BadFile, parseFile } from "@/lib/ingest/parsers";
import { storeDataset } from "@/lib/ingest/store";
import { rateLimit } from "@/lib/rateLimit";

export const maxDuration = 120;

const fromBlob = z.object({
  pathname: z.string().max(400),
  fileName: z.string().min(1).max(200),
  sheet: z.string().max(100).optional(),
});
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const app = await getContext();
  if (!app || !can(app.role, "uploads:manage")) return fail(403, "Your role cannot upload files.");
  if (!(await rateLimit(`upload:${app.userId}`, 20, 600)))
    return fail(429, "Too many uploads. Try again shortly.");

  let fileName: string;
  let data: Uint8Array;
  let sheet: string | undefined;
  let blobUrl: string | undefined;
  try {
    if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return fail(400, "No file.");
      if (file.size > MAX_BYTES) return fail(413, "Files are limited to 50 MB.");
      fileName = file.name;
      sheet = String(form.get("sheet") ?? "").slice(0, 100) || undefined;
      data = new Uint8Array(await file.arrayBuffer());
    } else {
      const body = fromBlob.parse(await request.json());
      // A pathname, never a URL: this can only read our own store, under this org's prefix.
      if (!body.pathname.startsWith(`${app.orgId}/`) || body.pathname.includes(".."))
        return fail(403, "Not your file.");
      const blob = await get(body.pathname, { access: "private", useCache: false });
      if (!blob?.stream) return fail(404, "Upload not found.");
      data = new Uint8Array(await new Response(blob.stream).arrayBuffer());
      if (data.byteLength > MAX_BYTES) return fail(413, "Files are limited to 50 MB.");
      ({ fileName, sheet } = body);
      blobUrl = blob.blob.url;
    }

    const parsed = await parseFile(fileName, data, sheet);
    const dataset = await withOrg(app.orgId, (tx) =>
      storeDataset(tx, app.orgId, app.userId, fileName, parsed, blobUrl),
    );
    return NextResponse.json({ id: dataset.id, rowCount: dataset.rowCount, sheets: parsed.sheets });
  } catch (error) {
    if (blobUrl) await del(blobUrl).catch(() => {});
    if (error instanceof BadFile) return fail(422, error.message);
    console.error(error);
    return fail(500, "That file could not be processed.");
  }
}
