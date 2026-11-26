import { describe, expect, it } from "vitest";
import { rollup } from "@/lib/analytics/rollup";
import { zonedToUtc } from "@/lib/analytics/timeRanges";
import { calcMonthlyBill, simulateShift, todMultiplier, type Tariff } from "@/lib/tariffs/calcBill";

const tz = "Asia/Kolkata";
const tariff: Tariff = {
  energyRate: 10,
  todSlabs: [
    { from: "22:00", to: "06:00", multiplier: 0.8 },
    { from: "18:00", to: "22:00", multiplier: 1.2 },
  ],
  demandCharge: 100,
  contractDemandKva: 200,
  fixedMonthly: 1000,
};
const at = (hhmm: number, date = "2026-11-10") => zonedToUtc(date, hhmm, tz);
const interval = (machineId: string, minutes: number, kwh: number, kvaMax: number) => ({
  machineId,
  ts: at(minutes),
  kwh,
  kvaMax,
});

describe("tariff engine", () => {
  it("applies slabs in plant time, including the one wrapping midnight", () => {
    expect(todMultiplier(at(23 * 60), tariff.todSlabs, tz)).toBe(0.8);
    expect(todMultiplier(at(5 * 60 + 45), tariff.todSlabs, tz)).toBe(0.8);
    expect(todMultiplier(at(6 * 60), tariff.todSlabs, tz)).toBe(1);
    expect(todMultiplier(at(18 * 60), tariff.todSlabs, tz)).toBe(1.2);
    expect(todMultiplier(at(22 * 60), tariff.todSlabs, tz)).toBe(0.8);
  });

  it("builds a bill and allocates demand charge by share at the peak interval", () => {
    const bill = calcMonthlyBill(
      [interval("a", 720, 100, 300), interval("b", 720, 50, 100), interval("a", 19 * 60, 100, 50)],
      tariff,
      tz,
    );
    expect(bill.energyCharge).toBe(2500);
    expect(bill.todAdjustment).toBeCloseTo(200);
    expect(bill.maxDemandKva).toBe(400);
    expect(bill.demandCharge).toBe(40_000);
    expect(bill.total).toBeCloseTo(2700 + 40_000 + 1000);
    expect(bill.machines.a.demandCost).toBeCloseTo(30_000);
    expect(bill.machines.b.demandCost).toBeCloseTo(10_000);
  });

  it("bills at least 75% of contract demand", () => {
    expect(calcMonthlyBill([interval("a", 720, 1, 10)], tariff, tz).billedDemandKva).toBe(150);
  });

  it("gives a power-factor incentive or penalty on the energy charge", () => {
    const pf = { incentiveAtOrAbove: 0.95, incentivePct: 2, penaltyBelow: 0.9, penaltyPct: 3 };
    const run = (powerFactor: number) =>
      calcMonthlyBill([{ ...interval("a", 720, 100, 10), powerFactor }], { ...tariff, pfIncentive: pf }, tz)
        .pfAdjustment;
    expect(run(0.97)).toBeCloseTo(-20);
    expect(run(0.92)).toBe(0);
    expect(run(0.85)).toBeCloseTo(30);
  });

  it("prices moving load out of the evening peak", () => {
    const result = simulateShift({
      intervals: [interval("furnace", 18 * 60, 100, 400), interval("other", 18 * 60, 10, 20)],
      tariff,
      timeZone: tz,
      machineIds: ["furnace"],
      fromWindow: { from: "18:00", to: "22:00" },
      toWindow: { from: "22:00", to: "06:00" },
    });
    expect(result.after.kwh).toBe(result.before.kwh);
    expect(result.before.todAdjustment - result.after.todAdjustment).toBeCloseTo(100 * 10 * 0.4);
    expect(result.after.maxDemandKva).toBe(400);
    expect(result.savingInr).toBeCloseTo(400 + (420 - 400) * 100);
  });
});

describe("rollup", () => {
  it("buckets by local hour and day under a half-hour offset", () => {
    const base = { machineId: "a", kwh: 5, kwAvg: 20, kwMax: 22, kvaMax: 23, powerFactor: 0.95 };
    const { hourly, daily } = rollup(
      [
        { ...base, ts: at(0), state: "running" },
        { ...base, ts: at(45), state: "idle" },
        { ...base, ts: at(23 * 60 + 45, "2026-11-09"), state: "off" },
      ],
      tariff,
      tz,
    );
    expect(hourly).toHaveLength(2);
    expect(daily.find((d) => d.day === "2026-11-10")).toMatchObject({
      kwh: 10,
      idleKwh: 5,
      runMin: 15,
      idleMin: 15,
      costInr: 80,
    });
  });
});
