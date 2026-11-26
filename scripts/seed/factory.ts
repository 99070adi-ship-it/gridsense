/** Static description of the fictional demo factory (ARCHITECTURE.md §13). */
import { createHash } from "node:crypto";
import type { Tariff } from "../../src/lib/tariffs/calcBill";

/** Stable UUID per key, so re-seeding keeps ids (and shared URLs) the same. */
export function seedId(key: string): string {
  const h = createHash("sha256").update(`gridsense:${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const ORG_ID = seedId("org");
export const TIME_ZONE = "Asia/Kolkata";

export const PLANTS = [
  { key: "pune", name: "Pune – Chakan", city: "Pune", state: "Maharashtra", contractKva: 1500 },
  { key: "chennai", name: "Chennai – Sriperumbudur", city: "Chennai", state: "Tamil Nadu", contractKva: 450 },
] as const;
export type PlantKey = (typeof PLANTS)[number]["key"];

export const LINES = [
  { key: "l1", plant: "pune", name: "Line 1 – Injection Moulding A" },
  { key: "l2", plant: "pune", name: "Line 2 – CNC Machining" },
  { key: "l3", plant: "pune", name: "Line 3 – Induction Melting" },
  { key: "l4", plant: "chennai", name: "Line 4 – Injection Moulding B" },
  { key: "l5", plant: "chennai", name: "Line 5 – Precision CNC" },
] as const;
export type LineKey = (typeof LINES)[number]["key"];

export type MachineType =
  "compressor" | "injection_molder" | "cnc" | "furnace" | "chiller" | "pump" | "conveyor" | "boiler";

export type SeedMachine = {
  key: string;
  name: string;
  type: MachineType;
  plant: PlantKey;
  line: LineKey | null;
  ratedKw: number;
  product?: string;
  unitsPerHour?: number;
};

const m = (
  key: string,
  name: string,
  type: MachineType,
  plant: PlantKey,
  line: LineKey | null,
  ratedKw: number,
  product?: string,
  unitsPerHour?: number,
): SeedMachine => ({ key, name, type, plant, line, ratedKw, product, unitsPerHour });

export const MACHINES: SeedMachine[] = [
  m("comp1", "Compressor 1", "compressor", "pune", null, 90),
  m("comp2", "Compressor 2", "compressor", "chennai", null, 75),
  m("comp3", "Compressor 3", "compressor", "pune", null, 110),
  m("imm1", "IMM-01", "injection_molder", "pune", "l1", 55, "AP-HSG-10", 110),
  m("imm2", "IMM-02", "injection_molder", "pune", "l1", 75, "AP-HSG-10", 140),
  m("imm3", "IMM-03", "injection_molder", "pune", "l1", 90, "EL-CAP-22", 220),
  m("imm4", "IMM-04", "injection_molder", "chennai", "l4", 30, "EL-CAP-22", 90),
  m("imm5", "IMM-05", "injection_molder", "chennai", "l4", 55, "AP-KNOB-07", 180),
  m("imm6", "IMM-06", "injection_molder", "chennai", "l4", 75, "AP-KNOB-07", 230),
  m("cnc2", "CNC-02", "cnc", "pune", "l2", 30, "AU-BRKT-01", 24),
  m("cnc3", "CNC-03", "cnc", "pune", "l2", 37, "AU-BRKT-01", 28),
  m("cnc4", "CNC-04", "cnc", "pune", "l2", 45, "AU-FLNG-04", 18),
  m("cnc5", "CNC-05", "cnc", "chennai", "l5", 30, "AU-SHFT-09", 20),
  m("cnc6", "CNC-06", "cnc", "chennai", "l5", 37, "AU-SHFT-09", 22),
  m("cnc7", "CNC-07", "cnc", "chennai", "l5", 45, "AU-FLNG-04", 16),
  m("furnace", "Induction Furnace", "furnace", "pune", "l3", 500, "CS-HUB-33", 60),
  m("chill1", "Chiller 1", "chiller", "pune", null, 120),
  m("chill2", "Chiller 2", "chiller", "chennai", null, 90),
  m("pump1", "Cooling Tower Pump 1", "pump", "pune", null, 22),
  m("pump2", "Cooling Tower Pump 2", "pump", "pune", null, 22),
  m("pump3", "Cooling Tower Pump 3", "pump", "chennai", null, 18.5),
  m("conv1", "Conveyor 1", "conveyor", "pune", "l2", 7.5),
  m("conv2", "Conveyor 2", "conveyor", "chennai", "l5", 7.5),
  m("boiler", "Boiler 1", "boiler", "pune", null, 45),
];

export const SHIFTS = [
  { key: "A", name: "Shift A", start: "06:00", end: "14:00" },
  { key: "B", name: "Shift B", start: "14:00", end: "22:00" },
  { key: "C", name: "Shift C", start: "22:00", end: "06:00" },
] as const;

/** Illustrative HT industrial structure. Not an actual MSEDCL or TANGEDCO rate card. */
export const sampleTariff = (contractDemandKva: number): Tariff => ({
  energyRate: 8.5,
  todSlabs: [
    { from: "22:00", to: "06:00", multiplier: 0.85 },
    { from: "09:00", to: "12:00", multiplier: 1.1 },
    { from: "18:00", to: "22:00", multiplier: 1.2 },
  ],
  demandCharge: 500,
  contractDemandKva,
  pfIncentive: { incentiveAtOrAbove: 0.95, incentivePct: 2, penaltyBelow: 0.9, penaltyPct: 3 },
  fixedMonthly: 15000,
});
