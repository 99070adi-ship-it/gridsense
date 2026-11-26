import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/app/ui";
import { ActionPills } from "@/components/motion/ActionPills";
import { aiConfigured, cheapModel } from "@/lib/ai/model";
import { pageData } from "@/lib/analytics/server";
import * as s from "@/lib/db/schema";
import { one, uuidParam, type SearchParams } from "@/lib/filters";
import { matchColumns, suggestTarget, TARGETS, type TargetKey } from "@/lib/ingest/mapColumns";
import { suggestWithModel } from "@/lib/ingest/suggestWithModel";
import { rateLimit } from "@/lib/rateLimit";
import { deleteAction, importAction } from "../actions";

export default async function Upload({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const id = uuidParam((await params).id);
  if (!id) notFound();
  const query = await searchParams;
  const { app, data } = await pageData(
    async (tx) => ({
      dataset: (await tx.select().from(s.datasets).where(eq(s.datasets.id, id)))[0],
      preview: await tx
        .select()
        .from(s.datasetRows)
        .where(eq(s.datasetRows.datasetId, id))
        .orderBy(s.datasetRows.rowNo)
        .limit(8),
    }),
    "uploads:manage",
  );
  const { dataset, preview } = data;
  if (!dataset) notFound();
  const names = dataset.columns.map((c) => c.name);

  let suggestion = dataset.kind === "table" && !dataset.mappedTo ? suggestTarget(names) : null;
  // Headers did not match anything: ask the cheap model, if one is configured.
  if (
    !suggestion &&
    dataset.kind === "table" &&
    !dataset.mappedTo &&
    !one(query.target) &&
    aiConfigured() &&
    (await rateLimit(`map:${app.userId}`, 20, 600))
  ) {
    suggestion = await suggestWithModel(cheapModel(), dataset.columns).catch(() => null);
  }
  const chosen = one(query.target);
  const target = (chosen && chosen in TARGETS ? chosen : suggestion?.target) as TargetKey | undefined;
  const mapping = target
    ? suggestion?.target === target
      ? suggestion.mapping
      : matchColumns(target, names)
    : {};

  return (
    <>
      <PageHeader
        title={dataset.name}
        note={`${dataset.rowCount.toLocaleString("en-IN")} ${dataset.kind === "document" ? "text sections" : "rows"}`}
      >
        <Link href="/uploads" className="text-sm underline underline-offset-4">
          ← All uploads
        </Link>
      </PageHeader>
      {one(query.done) && (
        <p role="status" className="bg-good/20 mb-3 rounded-2xl p-3 text-sm">
          {one(query.done)}
        </p>
      )}
      {one(query.problem) && (
        <p role="alert" className="bg-fault/20 mb-3 rounded-2xl p-3 text-sm">
          {one(query.problem)}
        </p>
      )}

      <Card>
        <h2 className="font-heading font-bold">Preview</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                {dataset.columns.map((c) => (
                  <th key={c.name} className="border-ink/20 border-b px-2 py-1 whitespace-nowrap">
                    {c.name} <span className="text-ink/50 font-normal">{c.type}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.map((r) => (
                <tr key={r.rowNo} className="border-ink/10 border-b">
                  {names.map((n) => (
                    <td key={n} className="max-w-md truncate px-2 py-1">
                      {String((r.data as Record<string, unknown>)[n] ?? "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {dataset.kind === "table" && !dataset.mappedTo && (
        <Card className="mt-3">
          <h2 className="font-heading font-bold">Import into your dashboards</h2>
          <p className="text-ink/60 text-xs">
            Optional. Without this the file stays as a dataset the analyst can still query.
          </p>
          <p className="mt-2 flex flex-wrap gap-2 text-sm">
            {(Object.keys(TARGETS) as TargetKey[]).map((key) => (
              <Link
                key={key}
                href={`/uploads/${id}?target=${key}`}
                className={`rounded-full px-3 py-1 ${key === target ? "bg-signal font-semibold" : "border-ink/25 border"}`}
              >
                {TARGETS[key].label}
              </Link>
            ))}
          </p>
          {target && (
            <form action={importAction} className="mt-3 grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="target" value={target} />
              {TARGETS[target].fields.map((f) => (
                <label key={`${target}.${f.key}`} className="text-sm">
                  {f.label}
                  {f.required && " *"}
                  <select
                    name={`map_${f.key}`}
                    defaultValue={mapping[f.key] ?? ""}
                    required={f.required}
                    className="border-ink/20 w-full rounded-xl border bg-white px-2 py-1.5"
                  >
                    <option value="">Not in this file</option>
                    {names.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button className="bg-signal rounded-full py-2 font-semibold sm:col-span-2">
                Check and import
              </button>
            </form>
          )}
        </Card>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <ActionPills
          actions={[
            {
              kind: "ask-ai",
              label: "Ask about this file",
              prompt: `Summarise the uploaded dataset "${dataset.name}" and point out anything unusual.`,
            },
          ]}
        />
        <form action={deleteAction}>
          <input type="hidden" name="id" value={id} />
          <button className="text-sm underline underline-offset-4">Delete upload</button>
        </form>
      </div>
      {dataset.mappedTo && (
        <p className="mt-2 text-xs opacity-60">
          Deleting the upload keeps the rows already imported into{" "}
          {TARGETS[dataset.mappedTo as TargetKey].label}.
        </p>
      )}
    </>
  );
}
