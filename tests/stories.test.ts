/** The planted stories must be discoverable, or the AI acceptance prompts in M4 cannot pass. */
import { describe, expect, it } from "vitest";
import { addDays, weekday, zonedParts } from "@/lib/analytics/timeRanges";
import { allDates, machineDay, MACHINES, production, spikeDates } from "../scripts/seed/generate";

const today = "2026-11-26";
const tz = "Asia/Kolkata";
const machine = (key: string) => MACHINES.find((m) => m.key === key)!;
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

function totals(key: string, from: string, to: string) {
  let kwh = 0;
  let units = 0;
  for (const date of allDates(to, from)) {
    const day = machineDay(machine(key), date, today);
    kwh += sum(day.readings.map((r) => r.kwh));
    for (const shift of ["A", "B"] as const)
      units += production(machine(key), date, shift, day.runMinutes[shift])?.unitsGood ?? 0;
  }
  return { kwh, units, perUnit: kwh / units };
}

describe("seed stories", () => {
  it("is deterministic and has 24 machines", () => {
    expect(MACHINES).toHaveLength(24);
    expect(machineDay(machine("cnc2"), "2026-05-04", today)).toEqual(
      machineDay(machine("cnc2"), "2026-05-04", today),
    );
  });

  it("1: Compressor 3 wastes the most idle energy on Sundays", () => {
    const sundays = allDates(today, addDays(today, -60)).filter((d) => weekday(d) === 0);
    const idle = MACHINES.map((m) => ({
      key: m.key,
      kwh: sum(
        sundays.flatMap((d) =>
          machineDay(m, d, today)
            .readings.filter((r) => r.state === "idle")
            .map((r) => r.kwh),
        ),
      ),
    })).sort((a, b) => b.kwh - a.kwh);
    expect(idle[0].key).toBe("comp3");
    expect(idle[0].kwh).toBeGreaterThan(10 * (idle[1].kwh + 1));
  });

  it("2: CNC-07 uses more energy per unit than three months ago", () => {
    const before = totals("cnc7", "2026-07-01", "2026-07-31");
    const now = totals("cnc7", "2026-11-01", "2026-11-25");
    expect(now.perUnit / before.perUnit).toBeGreaterThan(1.12);
    const peer =
      totals("cnc6", "2026-11-01", "2026-11-25").perUnit / totals("cnc6", "2026-07-01", "2026-07-31").perUnit;
    expect(Math.abs(peer - 1)).toBeLessThan(0.05);
  });

  it("3: the furnace often runs in the 18:00–22:00 peak", () => {
    const days = allDates("2026-11-25", "2026-10-01").filter((d) => weekday(d) !== 0);
    const peakDays = days.filter((d) =>
      machineDay(machine("furnace"), d, today).readings.some(
        (r) => r.state === "running" && zonedParts(r.ts, tz).minutes === 19 * 60,
      ),
    );
    expect(peakDays.length / days.length).toBeGreaterThan(0.5);
  });

  it("4: Line 2 improved about 10% per unit year on year", () => {
    const perUnit = (year: number) => {
      const t = ["cnc2", "cnc3", "cnc4"].map((k) => totals(k, `${year}-11-01`, `${year}-11-25`));
      return sum(t.map((x) => x.kwh)) / sum(t.map((x) => x.units));
    };
    const change = perUnit(2026) / perUnit(2025) - 1;
    expect(change).toBeLessThan(-0.07);
    expect(change).toBeGreaterThan(-0.13);
  });

  it("5: the two spike days hold Pune's two highest demand intervals", () => {
    const pune = MACHINES.filter((m) => m.plant === "pune");
    const peaks = allDates("2026-11-25", "2026-08-01").map((date) => {
      const byTs = new Map<number, number>();
      for (const m of pune)
        for (const r of machineDay(m, date, today).readings)
          byTs.set(+r.ts, (byTs.get(+r.ts) ?? 0) + r.kvaMax);
      return { date, kva: Math.max(...byTs.values()) };
    });
    peaks.sort((a, b) => b.kva - a.kva);
    expect(
      peaks
        .slice(0, 2)
        .map((p) => p.date)
        .sort(),
    ).toEqual(spikeDates(today));
    expect(peaks[0].kva).toBeGreaterThan(peaks[2].kva * 1.1);
    console.log("Pune peak kVA:", peaks.slice(0, 3));
  });
});
