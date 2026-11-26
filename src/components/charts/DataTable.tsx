"use client";

import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { useState, type ReactNode } from "react";
import { DiveLink } from "@/components/motion/DiveLink";
import { format, type Format } from "@/lib/format";
import { Sparkline } from "./Sparkline";

export type Column = { key: string; label: string; format?: Format | "spark"; hrefKey?: string };
export type TableRow = Record<string, string | number | number[] | null>;

/** Columns are described as data so server components can pass them. */
export function DataTable({
  columns,
  rows,
  initialSort,
}: {
  columns: Column[];
  rows: TableRow[];
  initialSort?: { id: string; desc: boolean };
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ? [initialSort] : []);
  const defs: ColumnDef<TableRow>[] = columns.map((c) => ({
    id: c.key,
    header: c.label,
    accessorFn: (row) => row[c.key] ?? undefined,
    sortUndefined: "last",
    enableSorting: c.format !== "spark",
    cell: ({ row }): ReactNode => {
      const value = row.original[c.key];
      if (c.format === "spark") return <Sparkline values={(value as number[]) ?? []} />;
      const text = format(value as string | number | null, c.format ?? "text");
      const href = c.hrefKey ? (row.original[c.hrefKey] as string) : null;
      return href ? (
        <DiveLink href={href} className="font-semibold underline underline-offset-4">
          {text}
        </DiveLink>
      ) : (
        text
      );
    },
  }));
  const table = useReactTable({
    data: rows,
    columns: defs,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  if (rows.length === 0)
    return <p className="text-ink/60 py-6 text-sm">Nothing to show for this selection.</p>;

  return (
    <div className="max-h-[32rem] overflow-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-card-cream sticky top-0">
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((h) => {
                const sorted = h.column.getIsSorted();
                return (
                  <th
                    key={h.id}
                    className="border-ink/20 border-b px-2 py-2 font-semibold whitespace-nowrap"
                    aria-sort={sorted ? (sorted === "asc" ? "ascending" : "descending") : "none"}
                  >
                    <button
                      type="button"
                      onClick={h.column.getToggleSortingHandler()}
                      disabled={!h.column.getCanSort()}
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {sorted === "asc" ? " ↑" : sorted === "desc" ? " ↓" : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id} className="border-ink/10 hover:bg-ink/5 border-b">
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id} className="px-2 py-2 whitespace-nowrap tabular-nums">
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
