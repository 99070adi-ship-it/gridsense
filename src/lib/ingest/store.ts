/** Every upload is first kept as a generic dataset; mapping it into a real table is a second step. */
import { bulkInsert } from "@/lib/db/bulk";
import type { Db } from "@/lib/db/client";
import * as s from "@/lib/db/schema";
import type { Parsed } from "./parsers";
import { inferColumns, normaliseRow } from "./validate";

export async function storeDataset(
  tx: Db,
  orgId: string,
  userId: string,
  fileName: string,
  parsed: Parsed,
  blobUrl?: string,
) {
  const columns = inferColumns(parsed.rows);
  const [dataset] = await tx
    .insert(s.datasets)
    .values({
      orgId,
      name: (parsed.sheet && (parsed.sheets?.length ?? 0) > 1
        ? `${fileName} · ${parsed.sheet}`
        : fileName
      ).slice(0, 200),
      sourceFile: fileName.slice(0, 200),
      blobUrl,
      kind: parsed.kind,
      columns,
      rowCount: parsed.rows.length,
      createdBy: userId,
    })
    .returning();
  await bulkInsert(
    tx,
    s.datasetRows,
    parsed.rows.map((row, i) => ({
      orgId,
      datasetId: dataset.id,
      rowNo: i + 1,
      data: normaliseRow(row, columns),
    })),
  );
  return dataset;
}
