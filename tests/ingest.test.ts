/** The four M5 file types, end to end: parse → dataset → import or query. */
import { sql } from "drizzle-orm";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import type { Ctx } from "@/lib/analytics/context";
import { rows } from "@/lib/analytics/context";
import { queryDataset } from "@/lib/analytics/datasets";
import { createPglite, type Db, type DbHandle } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import { withOrg } from "@/lib/db/rls";
import * as s from "@/lib/db/schema";
import { importDataset } from "@/lib/ingest/importRows";
import { suggestTarget } from "@/lib/ingest/mapColumns";
import { parseFile } from "@/lib/ingest/parsers";
import { storeDataset } from "@/lib/ingest/store";
import { toDateTime, toNumber } from "@/lib/ingest/validate";
import { ORG_ID, seedId } from "../scripts/seed/factory";
import { seed } from "../scripts/seed/seed";

const NOW = new Date("2026-11-26T06:00:00Z");
const ctx: Ctx = { orgId: ORG_ID, timezone: "Asia/Kolkata", emissionFactor: 0.71, now: NOW };
let handle: DbHandle;
const run = <T>(fn: (tx: Db) => Promise<T>, org = ORG_ID) => withOrg(org, fn, handle.db);
const bytes = (text: string) => new TextEncoder().encode(text);

async function upload(name: string, data: Uint8Array) {
  const parsed = await parseFile(name, data);
  return run((tx) => storeDataset(tx, ORG_ID, seedId("user:demo"), name, parsed));
}
const importAll = (id: string, columns: { name: string }[]) => {
  const found = suggestTarget(columns.map((c) => c.name))!;
  return { found, done: run((tx) => importDataset(tx, ctx, id, found.target, found.mapping)) };
};

beforeAll(async () => {
  handle = createPglite();
  await runMigrations(handle.db, false);
  await seed(handle.db, { now: NOW, from: "2026-11-23" });
}, 200_000);
afterAll(() => handle.close());

describe("value parsing", () => {
  it("reads Indian dates and digit grouping, and rejects impossible dates", () => {
    expect(toDateTime("05/11/2026 14:30")).toMatchObject({ date: "2026-11-05", minutes: 870 });
    expect(toDateTime("31/02/2026")).toBeNull();
    expect(toNumber("12,45,300")).toBe(1245300);
    expect(toNumber("12abc")).toBeNull();
  });
});

describe("uploads", () => {
  it("imports a CSV meter export, rebuilds rollups, and is idempotent per timestamp", async () => {
    const csv =
      "Meter ID,Timestamp,Energy kWh,Max kVA\nMTR-001,20/11/2026 10:00,10,45\nMTR-001,20/11/2026 10:15,12,50\n";
    const dataset = await upload("meters.csv", bytes(csv));
    const { found, done } = importAll(dataset.id, dataset.columns);
    expect(found.target).toBe("energy_readings");
    expect(await done).toBe(2);
    const [day] = await run((tx) =>
      rows<{ kwh: number; run_min: number; cost: number }>(
        tx,
        sql`select kwh::float8, run_min, cost_inr::float8 as cost from energy_daily where day = '2026-11-20' and machine_id = ${seedId("machine:comp1")}::uuid`,
      ),
    );
    expect(day).toMatchObject({ kwh: 22, run_min: 30 });
    expect(day.cost).toBeCloseTo(22 * 8.5 * 1.1);
    await expect(importAll(dataset.id, dataset.columns).done).rejects.toThrow(/already been imported/);
  });

  it("imports an XLSX production sheet, all or nothing", async () => {
    const make = (rowsIn: object[]) => {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rowsIn), "Output");
      return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }));
    };
    const good = {
      Date: "2026-11-02",
      "Line Name": "Line 2",
      "Product Code": "AU-BRKT-01",
      "Good Qty": 120,
      Rejected: 3,
    };
    const bad = await upload("bad.xlsx", make([good, { ...good, "Line Name": "Line 99" }]));
    const count = () =>
      run((tx) => rows<{ n: number }>(tx, sql`select count(*)::int as n from production_output`));
    const [before] = await count();
    await expect(importAll(bad.id, bad.columns).done).rejects.toThrow(/Row 2: unknown line/);
    expect((await count())[0].n).toBe(before.n);
    const ok = await upload("prod.xlsx", make([good]));
    expect(await importAll(ok.id, ok.columns).done).toBe(1);
  });

  it("imports a JSON CRM export", async () => {
    const dataset = await upload(
      "crm.json",
      bytes(JSON.stringify({ records: [{ "Customer ID": "Z-1", "Customer Name": "New Co", City: "Pune" }] })),
    );
    const { found, done } = importAll(dataset.id, dataset.columns);
    expect(found.target).toBe("customers");
    expect(await done).toBe(1);
  });

  it("keeps a PDF bill as a queryable document", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage().drawText("Electricity bill November: total amount Rs 4373687", {
      x: 40,
      y: 700,
      size: 12,
      font: await pdf.embedFont(StandardFonts.Helvetica),
    });
    const dataset = await upload("bill.pdf", await pdf.save());
    expect(dataset.kind).toBe("document");
    const out = await run((tx) =>
      queryDataset(tx, {
        datasetId: dataset.id,
        filters: [{ column: "text", op: "contains", value: "total amount" }],
      }),
    );
    expect(out.rows).toHaveLength(1);
  });

  it("aggregates a generic dataset and keeps hostile names as data", async () => {
    const csv = `dept,spend,"x'); drop table datasets;--"\nA,10,1\nA,5,2\nB,7,3\n`;
    const dataset = await upload("spend.csv", bytes(csv));
    const out = await run((tx) =>
      queryDataset(tx, {
        datasetId: dataset.id,
        groupBy: ["dept"],
        aggregates: [{ fn: "sum", column: "spend" }],
        orderBy: { column: "sum_spend" },
      }),
    );
    expect(out.rows).toEqual([
      { dept: "A", sum_spend: 15 },
      { dept: "B", sum_spend: 7 },
    ]);
    await run((tx) => queryDataset(tx, { datasetId: dataset.id, select: ["x'); drop table datasets;--"] }));
    await expect(run((tx) => queryDataset(tx, { datasetId: dataset.id, select: ["nope"] }))).rejects.toThrow(
      /Unknown column/,
    );
    const other = seedId("someone-else");
    await expect(run((tx) => queryDataset(tx, { datasetId: dataset.id }), other)).rejects.toThrow(
      /No such dataset/,
    );
    expect((await run((tx) => tx.select().from(s.datasets))).length).toBeGreaterThan(0);
  });

  it("rejects unsupported and empty files", async () => {
    await expect(parseFile("a.exe", bytes("x"))).rejects.toThrow(/Supported files/);
    await expect(parseFile("a.csv", bytes("a,b\n"))).rejects.toThrow(/no data rows/);
    await expect(parseFile("a.json", bytes("{"))).rejects.toThrow(/valid JSON/);
  });
});
