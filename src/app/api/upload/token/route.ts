/** Short-lived client token so files up to 50 MB go straight to private Blob storage. */
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { can } from "@/lib/auth/permissions";
import { getContext } from "@/lib/auth/session";
import { MAX_BYTES } from "@/lib/ingest/limits";

export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const app = await getContext();
        if (!app || !can(app.role, "uploads:manage")) throw new Error("Not allowed.");
        // Each org may only write under its own prefix.
        if (!pathname.startsWith(`${app.orgId}/`) || pathname.includes("..")) throw new Error("Bad path.");
        return { maximumSizeInBytes: MAX_BYTES, addRandomSuffix: true };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
