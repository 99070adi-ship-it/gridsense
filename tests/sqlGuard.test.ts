import { describe, expect, it } from "vitest";
import { checkSql } from "@/lib/analytics/sqlRunner";

const ok = [
  "select * from v_machines",
  "select machine_id, sum(kwh) from v_energy_daily where day >= '2026-01-01' group by 1 order by 2 desc limit 5;",
  "with t as (select day, sum(kwh) k from v_energy_daily group by day) select avg(k) from t",
  "select m.machine, round(sum(d.kwh)) from v_energy_daily d join v_machines m on m.machine_id = d.machine_id group by m.machine",
  "select extract(dow from day) as dow, sum(idle_kwh) from v_energy_daily group by 1",
  "select data->>'a' from v_dataset_rows union all select name from v_customers",
];

const bad = [
  "select set_config('app.org_id','00000000-0000-0000-0000-000000000000',true)",
  "select \"set_config\"('app.org_id','x',true) from v_machines",
  "select * from v_machines where set_config('role','none',true) is not null",
  "select current_setting('app.org_id')",
  "select * from machines",
  "select * from users",
  "select * from public.v_machines",
  "select * from v_machines; drop table machines",
  "delete from v_energy_daily",
  "update v_customers set name = 'x'",
  "with d as (delete from v_energy_daily returning *) select * from d",
  "select pg_sleep(10)",
  "select * from pg_catalog.pg_user",
  "select * from information_schema.tables",
  "select /* hi */ 1",
  "select 1 -- hi",
  "select $$x$$",
  "select e'\\x41'",
  "select lo_import('/etc/passwd')",
  "select query_to_xml('select 1', true, false, '')",
  "select * from (select * from organizations) t",
  "select (select email from users limit 1) from v_machines",
  "select * from v_machines where exists (select 1 from accounts)",
  "select repeat('x', 100000000)",
  "select * from generate_series(1, 1000000000)",
  "set role none",
  "copy v_machines to stdout",
];

describe("SQL guard", () => {
  it.each(ok)("allows %s", (q) => expect(() => checkSql(q)).not.toThrow());
  it.each(bad)("rejects %s", (q) => expect(() => checkSql(q)).toThrow());
});
