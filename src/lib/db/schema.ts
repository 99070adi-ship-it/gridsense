/**
 * ARCHITECTURE.md §5. Tenant tables carry org_id; RLS lives in drizzle/*_rls.sql.
 *
 * Child rows reference parents by (org_id, id), not id alone: foreign-key checks bypass
 * RLS, so a single-column FK would let one org attach rows to another org's machine.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { PfIncentive, TodSlab } from "@/lib/tariffs/calcBill";

const id = () => uuid("id").primaryKey().defaultRandom();
const num = (name: string) => numeric(name, { mode: "number" });
const tstz = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => tstz("created_at").notNull().defaultNow();
const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

// ── Tenancy & auth ──────────────────────────────────────────────────────────
export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  currency: text("currency").notNull().default("INR"),
  aiTone: text("ai_tone", { enum: ["professional", "balanced", "playful"] })
    .notNull()
    .default("balanced"),
  emissionFactor: num("emission_factor_kg_per_kwh").notNull().default(0.71),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { mode: "date" }),
  name: text("name"),
  image: text("image"),
  createdAt: createdAt(),
});

export const ROLES = ["owner", "admin", "manager", "maintenance", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const memberships = pgTable(
  "memberships",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orgId: orgId(),
    role: text("role", { enum: ROLES }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.orgId] })],
);

// ── Physical hierarchy ──────────────────────────────────────────────────────
export const plants = pgTable(
  "plants",
  { id: id(), orgId: orgId(), name: text("name").notNull(), city: text("city"), state: text("state") },
  (t) => [unique().on(t.orgId, t.id)],
);

export const lines = pgTable(
  "lines",
  { id: id(), orgId: orgId(), plantId: uuid("plant_id").notNull(), name: text("name").notNull() },
  (t) => [
    unique().on(t.orgId, t.id),
    foreignKey({ columns: [t.orgId, t.plantId], foreignColumns: [plants.orgId, plants.id] }).onDelete(
      "cascade",
    ),
  ],
);

export const machines = pgTable(
  "machines",
  {
    id: id(),
    orgId: orgId(),
    plantId: uuid("plant_id").notNull(),
    lineId: uuid("line_id"),
    name: text("name").notNull(),
    type: text("type").notNull(),
    ratedKw: num("rated_kw").notNull(),
    commissionedOn: date("commissioned_on"),
    meterId: text("meter_id"),
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    layout: jsonb("layout").$type<{ x: number; z: number; rot: number }>(),
  },
  (t) => [
    unique().on(t.orgId, t.id),
    foreignKey({ columns: [t.orgId, t.plantId], foreignColumns: [plants.orgId, plants.id] }).onDelete(
      "cascade",
    ),
    foreignKey({ columns: [t.orgId, t.lineId], foreignColumns: [lines.orgId, lines.id] }),
  ],
);

// ── Time series & rollups ───────────────────────────────────────────────────
export const MACHINE_STATES = ["running", "idle", "off", "fault"] as const;
export type MachineState = (typeof MACHINE_STATES)[number];

export const energyReadings = pgTable(
  "energy_readings",
  {
    orgId: orgId(),
    machineId: uuid("machine_id").notNull(),
    ts: tstz("ts").notNull(), // start of the interval
    kwh: num("kwh").notNull(),
    kwAvg: num("kw_avg"),
    kwMax: num("kw_max"),
    kvaMax: num("kva_max"),
    powerFactor: num("power_factor"),
    state: text("state", { enum: MACHINE_STATES }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.machineId, t.ts] }),
    index().on(t.orgId, t.ts),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }).onDelete(
      "cascade",
    ),
  ],
);

/** Columns shared by both rollups. idle_kwh is needed for the idle_share metric. */
const rollupColumns = () => ({
  orgId: orgId(),
  machineId: uuid("machine_id").notNull(),
  kwh: num("kwh").notNull(),
  idleKwh: num("idle_kwh").notNull(),
  kwMax: num("kw_max"),
  kvaMax: num("kva_max"),
  runMin: integer("run_min").notNull(),
  idleMin: integer("idle_min").notNull(),
  offMin: integer("off_min").notNull(),
  faultMin: integer("fault_min").notNull(),
});

export const energyHourly = pgTable(
  "energy_hourly",
  { ...rollupColumns(), hour: tstz("hour").notNull() },
  (t) => [
    primaryKey({ columns: [t.machineId, t.hour] }),
    index().on(t.orgId, t.hour),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }).onDelete(
      "cascade",
    ),
  ],
);

export const energyDaily = pgTable(
  "energy_daily",
  {
    ...rollupColumns(),
    day: date("day").notNull(), // plant-local date
    // ToD-aware energy charge only. Demand and fixed charges are monthly (calcBill.ts).
    costInr: num("cost_inr").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.machineId, t.day] }),
    index().on(t.orgId, t.day),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }).onDelete(
      "cascade",
    ),
  ],
);

// ── Production ──────────────────────────────────────────────────────────────
export const shifts = pgTable(
  "shifts",
  {
    id: id(),
    orgId: orgId(),
    plantId: uuid("plant_id").notNull(),
    name: text("name").notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
  },
  (t) => [
    unique().on(t.orgId, t.id),
    foreignKey({ columns: [t.orgId, t.plantId], foreignColumns: [plants.orgId, plants.id] }).onDelete(
      "cascade",
    ),
  ],
);

export const productionOutput = pgTable(
  "production_output",
  {
    id: id(),
    orgId: orgId(),
    lineId: uuid("line_id").notNull(),
    machineId: uuid("machine_id"),
    day: date("day").notNull(), // date the shift started
    shiftId: uuid("shift_id"),
    productCode: text("product_code").notNull(),
    unitsGood: integer("units_good").notNull(),
    unitsRejected: integer("units_rejected").notNull().default(0),
  },
  (t) => [
    index().on(t.orgId, t.day),
    foreignKey({ columns: [t.orgId, t.lineId], foreignColumns: [lines.orgId, lines.id] }).onDelete("cascade"),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }),
    foreignKey({ columns: [t.orgId, t.shiftId], foreignColumns: [shifts.orgId, shifts.id] }),
  ],
);

// ── Cost ────────────────────────────────────────────────────────────────────
export const tariffs = pgTable(
  "tariffs",
  {
    id: id(),
    orgId: orgId(),
    plantId: uuid("plant_id").notNull(),
    name: text("name").notNull(),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to"),
    energyRate: num("energy_rate_inr_per_kwh").notNull(),
    todSlabs: jsonb("tod_slabs").$type<TodSlab[]>().notNull(),
    demandCharge: num("demand_charge_inr_per_kva").notNull(),
    contractDemandKva: num("contract_demand_kva").notNull(),
    pfIncentive: jsonb("pf_incentive").$type<PfIncentive>(),
    fixedMonthly: num("fixed_monthly_inr").notNull().default(0),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.plantId], foreignColumns: [plants.orgId, plants.id] }).onDelete(
      "cascade",
    ),
  ],
);

export const utilityBills = pgTable(
  "utility_bills",
  {
    id: id(),
    orgId: orgId(),
    plantId: uuid("plant_id").notNull(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    kwh: num("kwh").notNull(),
    maxDemandKva: num("max_demand_kva").notNull(),
    amountInr: num("amount_inr").notNull(),
    blobUrl: text("blob_url"),
  },
  (t) => [
    foreignKey({ columns: [t.orgId, t.plantId], foreignColumns: [plants.orgId, plants.id] }).onDelete(
      "cascade",
    ),
  ],
);

// ── Maintenance / events ────────────────────────────────────────────────────
export const events = pgTable(
  "events",
  {
    id: id(),
    orgId: orgId(),
    machineId: uuid("machine_id").notNull(),
    ts: tstz("ts").notNull(),
    kind: text("kind", { enum: ["downtime", "maintenance", "alarm", "note"] }).notNull(),
    durationMin: integer("duration_min"),
    note: text("note"),
  },
  (t) => [
    index().on(t.orgId, t.ts),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }).onDelete(
      "cascade",
    ),
  ],
);

export const alerts = pgTable(
  "alerts",
  {
    id: id(),
    orgId: orgId(),
    machineId: uuid("machine_id"),
    ts: tstz("ts").notNull(),
    severity: text("severity", { enum: ["info", "warning", "critical"] }).notNull(),
    rule: text("rule").notNull(),
    message: text("message").notNull(),
    acknowledgedAt: tstz("acknowledged_at"),
    resolvedAt: tstz("resolved_at"),
  },
  (t) => [
    index().on(t.orgId, t.ts),
    foreignKey({ columns: [t.orgId, t.machineId], foreignColumns: [machines.orgId, machines.id] }).onDelete(
      "cascade",
    ),
  ],
);

// ── CRM ─────────────────────────────────────────────────────────────────────
export const customers = pgTable(
  "customers",
  {
    id: id(),
    orgId: orgId(),
    externalId: text("external_id").notNull(),
    source: text("source").notNull(),
    name: text("name").notNull(),
    industry: text("industry"),
    city: text("city"),
    owner: text("owner"),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.orgId, t.id), unique().on(t.orgId, t.source, t.externalId)],
);

export const orders = pgTable(
  "orders",
  {
    id: id(),
    orgId: orgId(),
    customerId: uuid("customer_id").notNull(),
    externalId: text("external_id").notNull(),
    productCode: text("product_code").notNull(),
    qty: integer("qty").notNull(),
    valueInr: num("value_inr").notNull(),
    status: text("status").notNull(),
    orderedOn: date("ordered_on").notNull(),
    deliveredOn: date("delivered_on"),
  },
  (t) => [
    index().on(t.orgId, t.orderedOn),
    foreignKey({
      columns: [t.orgId, t.customerId],
      foreignColumns: [customers.orgId, customers.id],
    }).onDelete("cascade"),
  ],
);

// ── Uploaded datasets ───────────────────────────────────────────────────────
export type DatasetColumn = { name: string; type: "number" | "text" | "date" | "bool"; sample: unknown[] };

export const datasets = pgTable(
  "datasets",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    sourceFile: text("source_file").notNull(),
    blobUrl: text("blob_url"),
    kind: text("kind", { enum: ["table", "document"] }).notNull(),
    columns: jsonb("columns").$type<DatasetColumn[]>().notNull(),
    rowCount: integer("row_count").notNull().default(0),
    mappedTo: text("mapped_to"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.orgId, t.id)],
);

export const datasetRows = pgTable(
  "dataset_rows",
  {
    orgId: orgId(),
    datasetId: uuid("dataset_id").notNull(),
    rowNo: integer("row_no").notNull(),
    data: jsonb("data").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetId, t.rowNo] }),
    foreignKey({ columns: [t.orgId, t.datasetId], foreignColumns: [datasets.orgId, datasets.id] }).onDelete(
      "cascade",
    ),
  ],
);

// document_chunks (pgvector) is phase 2.

// ── AI ──────────────────────────────────────────────────────────────────────
export const chatThreads = pgTable(
  "chat_threads",
  {
    id: id(),
    orgId: orgId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title"),
    createdAt: createdAt(),
    updatedAt: tstz("updated_at").notNull().defaultNow(),
  },
  (t) => [unique().on(t.orgId, t.id)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: id(),
    orgId: orgId(), // not in the §5 sketch, but RLS needs it
    threadId: uuid("thread_id").notNull(),
    role: text("role", { enum: ["user", "assistant", "system"] }).notNull(),
    parts: jsonb("parts").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.threadId, t.createdAt),
    foreignKey({
      columns: [t.orgId, t.threadId],
      foreignColumns: [chatThreads.orgId, chatThreads.id],
    }).onDelete("cascade"),
  ],
);

export const aiToolLogs = pgTable(
  "ai_tool_logs",
  {
    id: id(),
    orgId: orgId(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    threadId: uuid("thread_id"),
    tool: text("tool").notNull(),
    input: jsonb("input"),
    rowCount: integer("row_count"),
    durationMs: integer("duration_ms"),
    error: text("error"),
    isAdminAction: boolean("is_admin_action").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.orgId, t.createdAt)],
);

// ── Auth.js adapter tables. Not tenant data: only the owner connection reads them. ──
export const accounts = pgTable(
  "accounts",
  {
    userId: uuid("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").$type<"oauth" | "oidc" | "email" | "webauthn">().notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("providerAccountId").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("sessionToken").primaryKey(),
  userId: uuid("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

/** Fixed-window counters, used when Upstash is not configured. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: tstz("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);
