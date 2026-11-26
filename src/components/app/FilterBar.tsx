"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RANGE_PRESETS } from "@/lib/filters";

type Option = { id: string; name: string };
const field = "rounded-full border border-white/20 bg-night px-3 py-1.5 text-sm";

export function FilterBar({
  plants,
  lines,
  compare = true,
}: {
  plants: Option[];
  lines?: Option[];
  compare?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "plant") next.delete("line");
    router.replace(`${pathname}?${next}`, { scroll: false });
  }
  const select = (key: string, label: string, fallback: string, options: [string, string][]) => (
    <label className="flex items-center gap-1 text-xs">
      <span className="sr-only">{label}</span>
      <select
        className={field}
        value={params.get(key) ?? fallback}
        onChange={(e) => set(key, e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const dates = params.get("range") === "custom";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {select("range", "Date range", "this_month", Object.entries(RANGE_PRESETS))}
      {dates &&
        (["from", "to"] as const).map((k) => (
          <input
            key={k}
            type="date"
            aria-label={k}
            className={field}
            value={params.get(k) ?? ""}
            onChange={(e) => set(k, e.target.value)}
          />
        ))}
      {compare &&
        select("compare", "Compare to", "prev", [
          ["prev", "vs previous period"],
          ["yoy", "vs same period last year"],
        ])}
      {select("plant", "Plant", "", [
        ["", "All plants"],
        ...plants.map((p) => [p.id, p.name] as [string, string]),
      ])}
      {lines &&
        select("line", "Line", "", [
          ["", "All lines"],
          ...lines.map((l) => [l.id, l.name] as [string, string]),
        ])}
    </div>
  );
}
