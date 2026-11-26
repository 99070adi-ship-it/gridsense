/** CSV, XLSX/XLS, JSON and PDF → rows of plain values. Uploaded content is only ever data. */
import Papa from "papaparse";
import { extractText, getDocumentProxy } from "unpdf";
import * as XLSX from "xlsx";

export type RawRow = Record<string, unknown>;
export type Parsed = { kind: "table" | "document"; rows: RawRow[]; sheets?: string[]; sheet?: string };

export const MAX_ROWS = 50_000;
export const MAX_COLUMNS = 80;
export class BadFile extends Error {}

function table(rows: RawRow[], extra: Partial<Parsed> = {}): Parsed {
  if (!rows.length) throw new BadFile("The file has no data rows.");
  if (rows.length > MAX_ROWS)
    throw new BadFile(
      `The file has more than ${MAX_ROWS.toLocaleString("en-IN")} rows. Split it and upload in parts.`,
    );
  if (Object.keys(rows[0]).length > MAX_COLUMNS) throw new BadFile(`More than ${MAX_COLUMNS} columns.`);
  return { kind: "table", rows, ...extra };
}

export function parseCsv(text: string) {
  const out = Papa.parse<RawRow>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return table(out.data);
}

export function parseXlsx(data: Uint8Array, sheet?: string) {
  const book = XLSX.read(data, { type: "array", cellDates: true });
  const name = sheet && book.SheetNames.includes(sheet) ? sheet : book.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json<RawRow>(book.Sheets[name], { defval: null, raw: true });
  return table(rows, { sheets: book.SheetNames, sheet: name });
}

export function parseJson(text: string) {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new BadFile("That is not valid JSON.");
  }
  // Accept an array, or an object wrapping one (common in CRM exports).
  const list = Array.isArray(value) ? value : Object.values((value ?? {}) as object).find(Array.isArray);
  if (!list?.length || list.some((r) => !r || typeof r !== "object" || Array.isArray(r))) {
    throw new BadFile("Expected an array of objects.");
  }
  return table(list as RawRow[]);
}

export async function parsePdf(data: Uint8Array): Promise<Parsed> {
  const { text } = await extractText(await getDocumentProxy(data), { mergePages: false });
  const rows: RawRow[] = [];
  text.forEach((page, i) => {
    for (let at = 0; at < page.length; at += 1500) {
      const chunk = page.slice(at, at + 1500).trim();
      if (chunk) rows.push({ page: i + 1, text: chunk });
    }
  });
  if (!rows.length) throw new BadFile("No text found. Scanned PDFs are not supported yet.");
  return { kind: "document", rows: rows.slice(0, 2000) };
}

export async function parseFile(name: string, data: Uint8Array, sheet?: string): Promise<Parsed> {
  const extension = name.toLowerCase().split(".").pop();
  const text = () => new TextDecoder("utf-8").decode(data);
  try {
    if (extension === "csv") return parseCsv(text());
    if (extension === "xlsx" || extension === "xls") return parseXlsx(data, sheet);
    if (extension === "json") return parseJson(text());
    if (extension === "pdf") return await parsePdf(data);
  } catch (error) {
    if (error instanceof BadFile) throw error;
    throw new BadFile("The file could not be read. Is it damaged or password protected?");
  }
  throw new BadFile("Supported files: CSV, XLSX, XLS, JSON, PDF.");
}
