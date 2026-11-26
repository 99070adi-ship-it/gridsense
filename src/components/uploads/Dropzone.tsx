"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function Dropzone({ orgId, useBlob }: { orgId: string; useBlob: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState(false);
  const [choice, setChoice] = useState<{ file: File; id: string; sheets: string[] } | null>(null);

  async function send(file: File, sheet?: string) {
    setChoice(null);
    setStatus({ text: `Uploading ${file.name}…` });
    try {
      let request: RequestInit;
      if (useBlob) {
        const safe = file.name.replace(/[^\w.\- ]+/g, "_");
        const blob = await upload(`${orgId}/${safe}`, file, {
          access: "private",
          handleUploadUrl: "/api/upload/token",
        });
        request = {
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ pathname: blob.pathname, fileName: file.name, sheet }),
        };
      } else {
        const form = new FormData();
        form.set("file", file);
        if (sheet) form.set("sheet", sheet);
        request = { body: form };
      }
      setStatus({ text: "Reading the file…" });
      const response = await fetch("/api/upload", { method: "POST", ...request });
      const result = (await response.json()) as { id?: string; error?: string; sheets?: string[] };
      if (!response.ok || !result.id) throw new Error(result.error ?? "Upload failed.");
      // A workbook with several sheets: the first was read; offer the others.
      if (!sheet && (result.sheets?.length ?? 0) > 1) {
        setStatus({ text: "Read the first sheet." });
        setChoice({ file, id: result.id, sheets: result.sheets! });
        router.refresh();
        return;
      }
      router.push(`/uploads/${result.id}`);
    } catch (error) {
      setStatus({ text: (error as Error).message, error: true });
    }
  }

  return (
    <div>
      <label
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const file = e.dataTransfer.files[0];
          if (file) void send(file);
        }}
        className={`flex cursor-pointer flex-col items-center gap-1 rounded-3xl border-2 border-dashed p-8 text-center ${over ? "border-signal bg-signal/10" : "border-white/25"}`}
      >
        <span className="font-heading text-lg font-bold">Drop a file, or choose one</span>
        <span className="text-sm opacity-60">CSV, XLSX, XLS, JSON or PDF, up to 50 MB</span>
        <input
          type="file"
          accept=".csv,.xlsx,.xls,.json,.pdf"
          className="mt-2 text-sm"
          onChange={(e) => e.target.files?.[0] && void send(e.target.files[0])}
        />
        {status && (
          <span
            role={status.error ? "alert" : "status"}
            className={`mt-2 text-sm ${status.error ? "text-fault" : ""}`}
          >
            {status.text}
          </span>
        )}
      </label>
      {choice && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            className="bg-signal text-ink rounded-full px-3 py-1 font-semibold"
            onClick={() => router.push(`/uploads/${choice.id}`)}
          >
            Use “{choice.sheets[0]}”
          </button>
          {choice.sheets.slice(1).map((name) => (
            <button
              key={name}
              type="button"
              className="rounded-full border border-white/30 px-3 py-1"
              onClick={() => send(choice.file, name)}
            >
              Read “{name}” too
            </button>
          ))}
        </p>
      )}
    </div>
  );
}
