/**
 * run_readonly_sql (§10.3). Several independent layers:
 *   1. a character/keyword screen that removes places where parsers could disagree;
 *   2. an AST check: one SELECT, allow-listed views and functions only;
 *   3. a read-only transaction, as a role that can only SELECT the org-filtered views;
 *   4. a statement timeout and a row cap.
 * set_config() must never get through: it would let a query choose another org.
 */
import { sql } from "drizzle-orm";
import { parse } from "pgsql-ast-parser";
import type { Db } from "@/lib/db/client";
import { rows } from "./context";

export const ALLOWED_VIEWS = [
  "v_energy_daily",
  "v_energy_hourly",
  "v_production",
  "v_orders",
  "v_customers",
  "v_machines",
  "v_dataset_rows",
];

const ALLOWED_FUNCTIONS = new Set(
  [
    "count sum avg min max stddev stddev_pop stddev_samp variance percentile_cont percentile_disc mode",
    "array_agg string_agg bool_and bool_or",
    "round floor ceil ceiling abs sqrt power mod greatest least coalesce nullif sign ln log exp trunc width_bucket",
    "date_trunc date_part extract to_char to_date to_timestamp age now make_date timezone",
    "lower upper trim ltrim rtrim length substr substring replace concat concat_ws split_part left right position strpos",
    "row_number rank dense_rank lag lead first_value last_value ntile cume_dist percent_rank",
    "jsonb_extract_path_text jsonb_typeof",
  ]
    .join(" ")
    .split(" "),
);

export class SqlRejected extends Error {}
const reject = (why: string): never => {
  throw new SqlRejected(why);
};

export function checkSql(input: string): string {
  const query = input.trim().replace(/;\s*$/, "");
  if (!query || query.length > 4000) reject("Query is empty or too long.");
  if (/--|\/\*|\\|\$|;/.test(query))
    reject("Comments, backslashes, dollar quoting and multiple statements are not allowed.");
  if (
    /set_config|current_setting|current_org_id|\bpg_|dblink|lo_|query_to_xml|information_schema|u&/i.test(
      query,
    )
  ) {
    reject("That function or catalogue is not available.");
  }

  let statements;
  try {
    statements = parse(query);
  } catch {
    reject("Could not parse the query. Use a plain SELECT or WITH … SELECT.");
  }
  if (statements!.length !== 1) reject("Exactly one statement is allowed.");

  const ctes = new Set<string>();
  const tables: { name: string; schema?: string }[] = [];
  const SELECTS = new Set(["select", "with", "union", "union all", "values", "with recursive"]);

  function walk(node: unknown) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (typeof n.type === "string") {
      if (
        /^(insert|update|delete|create|drop|alter|set|truncate|grant|revoke|do|copy|show|begin|commit|rollback)\b/.test(
          n.type,
        )
      ) {
        reject("Only SELECT is allowed.");
      }
      if (n.type === "table") tables.push(n.name as { name: string; schema?: string });
      if (n.type === "call") {
        const fn = n.function as { name: string; schema?: string };
        if (fn.schema || !ALLOWED_FUNCTIONS.has(fn.name.toLowerCase()))
          reject(`Function ${fn.name} is not allowed.`);
      }
    }
    if (Array.isArray(n.bind)) {
      for (const b of n.bind as { alias: { name: string }; statement: { type: string } }[]) {
        if (!SELECTS.has(b.statement.type)) reject("Only SELECT is allowed.");
        ctes.add(b.alias.name.toLowerCase());
      }
    }
    Object.values(n).forEach(walk);
  }

  const [statement] = statements!;
  if (!SELECTS.has(statement.type)) reject("Only SELECT is allowed.");
  walk(statement);
  for (const t of tables) {
    const name = t.name.toLowerCase();
    if (t.schema || !(ALLOWED_VIEWS.includes(name) || ctes.has(name))) {
      reject(`Only these views can be queried: ${ALLOWED_VIEWS.join(", ")}.`);
    }
  }
  return query;
}

/**
 * `db` should be the DATABASE_URL_READONLY connection when there is one. Otherwise the
 * transaction drops to the read-only role on the main connection.
 */
export async function runReadonlySql(db: Db, orgId: string, input: string, ownLogin = false) {
  const query = checkSql(input);
  return db.transaction(async (tx) => {
    await tx.execute(sql`set transaction read only`);
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    await tx.execute(sql`set local statement_timeout = '5s'`);
    if (!ownLogin) await tx.execute(sql`set local role gridsense_readonly`);
    return rows(tx as Db, sql.raw(`select * from (${query}) q limit 1000`));
  });
}
