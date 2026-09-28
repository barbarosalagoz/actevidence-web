-- Cluster bootstrap, run once by a superuser before migrations (idempotent).
-- Creates login roles with no privileges; each migration grants exactly what a role needs.
-- Passwords are set separately from secret files (infra/postgres/init/10-roles.sh), never here.
--
--   ae_migrator     owns the schema and runs migrations. Not used by the running API.
--   ae_api_public   public listener: may insert leads and scan requests, but cannot read leads.
--   ae_api_staff    staff listener (tailnet only): reads leads, reviews findings, releases reports.
--   ae_maintenance  background jobs: retention purge and notification outbox.
--   ae_api_engine   engine routes (public listener): may only execute the queue functions. The engine itself
--                   never connects to the database.
--   ae_anchor_worker the Stellar anchor worker: may only execute the anchor queue functions (docs/VERIFIED.md).
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['ae_migrator', 'ae_api_public', 'ae_api_staff', 'ae_maintenance', 'ae_api_engine', 'ae_anchor_worker'] LOOP
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION', r);
    END IF;
  END LOOP;
END
$$;

ALTER ROLE ae_api_public SET search_path = app;
ALTER ROLE ae_api_staff SET search_path = app;
ALTER ROLE ae_maintenance SET search_path = app;
ALTER ROLE ae_api_engine SET search_path = app;
ALTER ROLE ae_anchor_worker SET search_path = app;
ALTER ROLE ae_migrator SET search_path = app;

-- Statement timeouts: a slow query must not hold a public request open.
ALTER ROLE ae_api_public SET statement_timeout = '5s';
ALTER ROLE ae_api_staff SET statement_timeout = '15s';
ALTER ROLE ae_maintenance SET statement_timeout = '60s';
ALTER ROLE ae_api_engine SET statement_timeout = '15s';
ALTER ROLE ae_anchor_worker SET statement_timeout = '15s';
