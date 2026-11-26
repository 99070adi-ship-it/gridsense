/** Known tables a file can be mapped onto, with header heuristics for suggestions. */
export type Field = { key: string; label: string; required: boolean; hints: string[] };
export type TargetKey = "energy_readings" | "production_output" | "utility_bills" | "customers" | "orders";

const f = (key: string, label: string, required: boolean, ...hints: string[]): Field => ({
  key,
  label,
  required,
  hints: [key, ...hints],
});

export const TARGETS: Record<TargetKey, { label: string; fields: Field[] }> = {
  energy_readings: {
    label: "Meter readings",
    fields: [
      f("machine", "Machine name or meter id", true, "machinename", "meterid", "meter", "asset", "equipment"),
      f("ts", "Timestamp", true, "timestamp", "datetime", "time", "date"),
      f("kwh", "Energy in the interval (kWh)", true, "energy", "energykwh", "consumption", "units consumed"),
      f("kw_avg", "Average kW", false, "avgkw", "kw", "load"),
      f("kw_max", "Peak kW", false, "maxkw", "peakkw"),
      f("kva_max", "Peak kVA", false, "maxkva", "kva", "demand"),
      f("power_factor", "Power factor", false, "pf", "powerfactor"),
      f("state", "State (running, idle, off, fault)", false, "status", "mode"),
    ],
  },
  production_output: {
    label: "Production output",
    fields: [
      f("day", "Date", true, "date", "productiondate"),
      f("line", "Line name", true, "linename", "productionline"),
      f("product_code", "Product code", true, "product", "sku", "itemcode", "partno"),
      f("units_good", "Good units", true, "good", "goodqty", "okqty", "output", "units"),
      f("units_rejected", "Rejected units", false, "rejected", "rejects", "scrap", "ngqty"),
      f("shift", "Shift", false, "shiftname"),
      f("machine", "Machine", false, "machinename"),
    ],
  },
  utility_bills: {
    label: "Utility bills",
    fields: [
      f("plant", "Plant name", true, "plantname", "site"),
      f("period_start", "Period start", true, "from", "billfrom", "startdate"),
      f("period_end", "Period end", true, "to", "billto", "enddate"),
      f("kwh", "kWh", true, "units", "consumption", "energy"),
      f("max_demand_kva", "Max demand (kVA)", true, "md", "maxdemand", "demandkva"),
      f("amount_inr", "Amount (₹)", true, "amount", "total", "billamount"),
    ],
  },
  customers: {
    label: "Customers",
    fields: [
      f("external_id", "Customer id", true, "id", "customerid", "accountid"),
      f("name", "Name", true, "customername", "accountname", "company"),
      f("industry", "Industry", false, "sector"),
      f("city", "City", false, "billingcity", "location"),
      f("owner", "Account owner", false, "accountowner", "salesperson"),
    ],
  },
  orders: {
    label: "Orders",
    fields: [
      f("external_id", "Order id", true, "orderid", "orderno", "so"),
      f("customer", "Customer id or name", true, "customerid", "customername", "account"),
      f("product_code", "Product code", true, "product", "sku", "itemcode"),
      f("qty", "Quantity", true, "quantity", "units"),
      f("value_inr", "Value (₹)", true, "value", "amount", "total"),
      f("ordered_on", "Order date", true, "orderdate", "date"),
      f("status", "Status", false, "stage"),
      f("delivered_on", "Delivery date", false, "deliverydate", "delivered"),
    ],
  },
};

export type Mapping = Record<string, string>; // field key → column name

const simple = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function matchColumns(target: TargetKey, columns: string[]): Mapping {
  const mapping: Mapping = {};
  const used = new Set<string>();
  // Exact header matches first, so a loose hint cannot steal a better column.
  for (const exact of [true, false]) {
    for (const field of TARGETS[target].fields) {
      if (mapping[field.key]) continue;
      const found = columns.find((c) => {
        if (used.has(c)) return false;
        const name = simple(c);
        return field.hints.some((h) =>
          exact ? name === simple(h) : simple(h).length > 3 && name.includes(simple(h)),
        );
      });
      if (found) {
        mapping[field.key] = found;
        used.add(found);
      }
    }
  }
  return mapping;
}

/** The best target whose required fields all have a column, or null to keep it generic. */
export function suggestTarget(columns: string[]): { target: TargetKey; mapping: Mapping } | null {
  const scored = (Object.keys(TARGETS) as TargetKey[])
    .map((target) => ({ target, mapping: matchColumns(target, columns) }))
    .filter(({ target, mapping }) =>
      TARGETS[target].fields.every((field) => !field.required || mapping[field.key]),
    )
    .sort((a, b) => Object.keys(b.mapping).length - Object.keys(a.mapping).length);
  return scored[0] ?? null;
}
