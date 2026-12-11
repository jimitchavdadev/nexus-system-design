#!/usr/bin/env bash
set -euo pipefail

PG_HOST="${PG_HOST:-127.0.0.1}"
PG_PORT="${PG_PORT:-5432}"
PG_SUPER="${PG_SUPER:-postgres}"

psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_SUPER" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexus_migrator') THEN
    CREATE ROLE nexus_migrator WITH LOGIN PASSWORD 'nexus_migrator_dev' CREATEDB;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexus_app') THEN
    CREATE ROLE nexus_app WITH LOGIN PASSWORD 'nexus_app_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
SQL

for DB in nexus_dev nexus_test; do
  EXISTS=$(psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_SUPER" -tAc "SELECT 1 FROM pg_database WHERE datname='${DB}';")
  if [ "$EXISTS" != "1" ]; then
    psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_SUPER" -c "CREATE DATABASE ${DB} OWNER nexus_migrator;"
  fi
  psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_SUPER" -d "$DB" -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"
done

echo "PostgreSQL 18 isolated databases (nexus_dev, nexus_test) and NOBYPASSRLS role (nexus_app) ready."
