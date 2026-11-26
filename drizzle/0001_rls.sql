-- Roles. gridsense_app is what withOrg() switches to; gridsense_readonly serves run_readonly_sql.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gridsense_app') THEN CREATE ROLE gridsense_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gridsense_readonly') THEN CREATE ROLE gridsense_readonly NOLOGIN; END IF;
END $$;
--> statement-breakpoint
GRANT gridsense_app TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO gridsense_app, gridsense_readonly;
--> statement-breakpoint
CREATE FUNCTION current_org_id() RETURNS uuid LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
-- Every tenant table: no org set means no rows.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'memberships','plants','lines','machines','energy_readings','energy_hourly','energy_daily','shifts',
    'production_output','tariffs','utility_bills','events','alerts','customers','orders','datasets',
    'dataset_rows','chat_threads','chat_messages','ai_tool_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO gridsense_app', t);
  END LOOP;
END $$;
--> statement-breakpoint
-- The audit log is append-only for the application.
REVOKE UPDATE, DELETE ON ai_tool_logs FROM gridsense_app;
--> statement-breakpoint
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON organizations USING (id = current_org_id()) WITH CHECK (id = current_org_id());
--> statement-breakpoint
GRANT SELECT, UPDATE ON organizations TO gridsense_app;
--> statement-breakpoint
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_members ON users FOR SELECT
  USING (EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = users.id AND m.org_id = current_org_id()));
--> statement-breakpoint
GRANT SELECT ON users TO gridsense_app;
--> statement-breakpoint
-- Views run with their owner's rights (which skips RLS), so each one filters by org itself.
-- run_readonly_sql (M4) must reject set_config(), or a query could change app.org_id.
CREATE VIEW v_machines WITH (security_barrier) AS
  SELECT m.id AS machine_id, m.name AS machine, m.type, m.rated_kw, m.tags,
         p.id AS plant_id, p.name AS plant, l.id AS line_id, l.name AS line
  FROM machines m
  JOIN plants p ON p.id = m.plant_id AND p.org_id = m.org_id
  LEFT JOIN lines l ON l.id = m.line_id AND l.org_id = m.org_id
  WHERE m.org_id = current_org_id();
--> statement-breakpoint
CREATE VIEW v_energy_daily WITH (security_barrier) AS
  SELECT machine_id, day, kwh, idle_kwh, kw_max, kva_max, run_min, idle_min, off_min, fault_min, cost_inr
  FROM energy_daily WHERE org_id = current_org_id();
--> statement-breakpoint
CREATE VIEW v_energy_hourly WITH (security_barrier) AS
  SELECT machine_id, hour, kwh, idle_kwh, kw_max, kva_max, run_min, idle_min, off_min, fault_min
  FROM energy_hourly WHERE org_id = current_org_id();
--> statement-breakpoint
CREATE VIEW v_production WITH (security_barrier) AS
  SELECT line_id, machine_id, day, shift_id, product_code, units_good, units_rejected
  FROM production_output WHERE org_id = current_org_id();
--> statement-breakpoint
CREATE VIEW v_customers WITH (security_barrier) AS
  SELECT id AS customer_id, name, industry, city, owner, source, created_at
  FROM customers WHERE org_id = current_org_id();
--> statement-breakpoint
CREATE VIEW v_orders WITH (security_barrier) AS
  SELECT id AS order_id, customer_id, product_code, qty, value_inr, status, ordered_on, delivered_on
  FROM orders WHERE org_id = current_org_id();
--> statement-breakpoint
CREATE VIEW v_dataset_rows WITH (security_barrier) AS
  SELECT r.dataset_id, d.name AS dataset, r.row_no, r.data
  FROM dataset_rows r
  JOIN datasets d ON d.id = r.dataset_id AND d.org_id = r.org_id
  WHERE r.org_id = current_org_id();
--> statement-breakpoint
GRANT SELECT ON v_machines, v_energy_daily, v_energy_hourly, v_production, v_customers, v_orders, v_dataset_rows
  TO gridsense_readonly;
