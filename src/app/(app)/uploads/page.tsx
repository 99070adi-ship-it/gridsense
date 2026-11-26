import { desc } from "drizzle-orm";
import { PageHeader } from "@/components/app/ui";
import { DiveLink } from "@/components/motion/DiveLink";
import { PassCard } from "@/components/motion/PassCard";
import { Stagger } from "@/components/motion/Stagger";
import { Dropzone } from "@/components/uploads/Dropzone";
import { pageData } from "@/lib/analytics/server";
import * as s from "@/lib/db/schema";
import { TARGETS, type TargetKey } from "@/lib/ingest/mapColumns";

export default async function Uploads() {
  const { app, data } = await pageData(
    (tx) => tx.select().from(s.datasets).orderBy(desc(s.datasets.createdAt)).limit(100),
    "uploads:manage",
  );
  return (
    <>
      <PageHeader
        title="Uploads"
        note="Files are checked first. Nothing reaches your dashboards until you import it."
      />
      <Dropzone orgId={app.orgId} useBlob={Boolean(process.env.BLOB_READ_WRITE_TOKEN)} />
      <Stagger className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.map((d) => (
          <DiveLink key={d.id} href={`/uploads/${d.id}`} className="block">
            <PassCard
              variant="insight"
              id={d.kind === "document" ? "Document" : "Dataset"}
              title={d.name}
              figure={d.rowCount.toLocaleString("en-IN")}
              figureLabel={d.kind === "document" ? "text sections" : "rows"}
              facts={[
                { label: "Columns", value: d.columns.length },
                {
                  label: "Mapped to",
                  value: d.mappedTo ? TARGETS[d.mappedTo as TargetKey].label : "Kept as is",
                },
              ]}
              status={{
                tone: d.mappedTo ? "good" : "neutral",
                label: d.mappedTo ? "Imported" : "Ready to query",
              }}
            />
          </DiveLink>
        ))}
      </Stagger>
      {data.length === 0 && <p className="mt-4 text-sm opacity-60">No files yet.</p>}
    </>
  );
}
