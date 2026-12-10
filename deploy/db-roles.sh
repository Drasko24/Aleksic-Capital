#!/bin/sh
# Nalozi baze (docs/plans/backend-admin.md, scripts/db/init-roles.sh za DEV): ac_owner (vlasnik šeme, migracije) i
# ac_app (runtime, samo DML, bez DDL). Baza `aleksic_capital` postoji (POSTGRES_DB); bootstrap korisnik `ac` je samo za init.
# Prazan volumen: Postgres ga pokreće sam iz /docker-entrypoint-initdb.d (deploy/compose.yml).
# Postojeća baza (idempotentno; sa hosta, jer mount u kontejneru poslije kopiranja bundle-a ima staru verziju):
#   $P exec -T db sh -s < /srv/sites/aleksic-capital/bundle/db-roles.sh
# Lozinke dolaze iz okruženja kontejnera (.env); psql ih ubacuje kao literale (:'var'), ne kroz shell.
set -eu
# Prazna lozinka ne smije tiho postati `PASSWORD ''`.
: "${AC_OWNER_PASSWORD:?AC_OWNER_PASSWORD nije postavljen}" "${AC_APP_PASSWORD:?AC_APP_PASSWORD nije postavljen}"
# Lozinke se čitaju unutar psql-a (\getenv), ne kroz argumente: ne vide se u `ps` ni /proc/<pid>/cmdline.
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v db="$POSTGRES_DB" <<'SQL'
\getenv owner_pw AC_OWNER_PASSWORD
\getenv app_pw AC_APP_PASSWORD
SELECT 'CREATE ROLE ac_owner' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ac_owner') \gexec
SELECT 'CREATE ROLE ac_app' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ac_app') \gexec
ALTER ROLE ac_owner WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'owner_pw';
ALTER ROLE ac_app WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'app_pw';

ALTER DATABASE :"db" OWNER TO ac_owner;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO ac_owner, ac_app;
-- Ostale baze na serveru: PUBLIC po podrazumijevanom ACL-u smije CONNECT, a na postgres i TEMP.
-- Vlasnik (superuser iz POSTGRES_USER) zadržava pristup.
REVOKE CONNECT ON DATABASE postgres, template1 FROM PUBLIC;
REVOKE TEMP ON DATABASE postgres FROM PUBLIC;
ALTER SCHEMA public OWNER TO ac_owner;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ac_app;

-- Postojeći objekti (ponovno pokretanje na postojećoj bazi) prelaze na ac_owner.
SELECT format('ALTER SCHEMA %I OWNER TO ac_owner', nspname) FROM pg_namespace
  WHERE nspname = 'drizzle' \gexec
SELECT format('ALTER TABLE %I.%I OWNER TO ac_owner', schemaname, tablename) FROM pg_tables
  WHERE schemaname IN ('public', 'drizzle') AND tableowner <> 'ac_owner' \gexec
SELECT format('ALTER SEQUENCE %I.%I OWNER TO ac_owner', schemaname, sequencename) FROM pg_sequences
  WHERE schemaname IN ('public', 'drizzle') AND sequenceowner <> 'ac_owner' \gexec
SELECT format('ALTER TYPE public.%I OWNER TO ac_owner', t.typname) FROM pg_type t
  JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'public' AND t.typtype = 'e' AND pg_get_userbyid(t.typowner) <> 'ac_owner' \gexec

-- Kao u DEV-u (scripts/db/init-roles.sh): tabele i sekvence koje pravi ac_owner (migracije) automatski dobijaju DML za
-- ac_app; izuzeci (audit_log: samo SELECT, INSERT; purge_audit_log) rješava migracija 0001. Nove funkcije ne dobijaju
-- EXECUTE za PUBLIC; ac_app ih dobija izričito u migraciji.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ac_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ac_app;
-- Audit trag je samo za dopisivanje. Na praznoj bazi tabele još nema: oduzima je migracija 0001.
SELECT 'REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_log FROM ac_app'
  WHERE to_regclass('public.audit_log') IS NOT NULL \gexec
ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ac_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ac_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
