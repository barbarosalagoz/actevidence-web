-- Run once by a superuser after roles.sql, connected to the maintenance database.
-- \gexec keeps it idempotent.
SELECT 'CREATE DATABASE actevidence OWNER ae_migrator ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'actevidence')
\gexec
REVOKE ALL ON DATABASE actevidence FROM PUBLIC;
GRANT CONNECT ON DATABASE actevidence TO ae_migrator, ae_api_public, ae_api_staff, ae_maintenance, ae_api_engine, ae_anchor_worker;
GRANT CREATE ON DATABASE actevidence TO ae_migrator;

-- The app schema must exist before sqlx creates its migration bookkeeping table in it.
\connect actevidence
CREATE SCHEMA IF NOT EXISTS app AUTHORIZATION ae_migrator;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
