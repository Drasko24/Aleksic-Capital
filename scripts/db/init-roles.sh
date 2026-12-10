#!/bin/sh
# Pri prvom pokretanju baze (prazan volumen). Pravi uloge i baze za AleksicCapital DEV:
#   ac_owner  vlasnik baza, migracije (MIGRATE_DATABASE_URL)
#   ac_app    runtime, samo DML (DATABASE_URL), bez DDL/DROP i bez pristupa drugim bazama
#   aleksic_capital, aleksic_capital_test, aleksic_capital_b_test, aleksic_capital_e2e  aplikacione baze (dev, testovi,
#   druga test baza za provjeru izolacije keša, Playwright)
#   ac_decoy  prazna baza kojom se testira izolacija (ac_app ne smije ni da se spoji)
# Lozinke dolaze iz okruženja kontejnera; psql ih ubacuje kao literale (:'var'), ne kroz shell.
set -eu

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres \
  -v owner_pw="$AC_OWNER_PASSWORD" -v app_pw="$AC_APP_PASSWORD" <<'SQL'
CREATE ROLE ac_owner LOGIN PASSWORD :'owner_pw' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE ROLE ac_app   LOGIN PASSWORD :'app_pw'   NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE DATABASE aleksic_capital      OWNER ac_owner;
CREATE DATABASE aleksic_capital_test OWNER ac_owner;
CREATE DATABASE aleksic_capital_b_test OWNER ac_owner;
CREATE DATABASE aleksic_capital_e2e  OWNER ac_owner;
CREATE DATABASE ac_decoy;
-- Podrazumijevano PUBLIC može CONNECT (i TEMP) na svaku bazu; ovdje se to gasi svuda.
REVOKE CONNECT, TEMP ON DATABASE postgres, template1, ac_decoy FROM PUBLIC;
REVOKE ALL ON DATABASE aleksic_capital, aleksic_capital_test, aleksic_capital_b_test, aleksic_capital_e2e FROM PUBLIC;
GRANT CONNECT ON DATABASE aleksic_capital, aleksic_capital_test, aleksic_capital_b_test, aleksic_capital_e2e TO ac_owner, ac_app;
SQL

for db in aleksic_capital aleksic_capital_test aleksic_capital_b_test aleksic_capital_e2e; do
  psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$db" <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ac_app;
-- Tabele i sekvence koje pravi ac_owner (migracije) automatski dobijaju DML za ac_app.
-- Izuzeci (npr. audit_log: samo SELECT, INSERT) se rješavaju u migraciji te tabele.
ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ac_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ac_app;
-- Nove funkcije ne dobijaju EXECUTE za PUBLIC; ac_app ih dobija izričito u migraciji.
ALTER DEFAULT PRIVILEGES FOR ROLE ac_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
SQL
done
