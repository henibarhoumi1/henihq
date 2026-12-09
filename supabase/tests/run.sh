#!/bin/sh
# Apply every migration to a fresh local database and run the rule checks. Needs Postgres 16 on port 5433.
set -e
H="-h ${PGHOST:-/tmp/pgd} -p ${PGPORT:-5433} -U postgres -v ON_ERROR_STOP=1 -q"
D=$(dirname "$0")
psql $H -c "drop database if exists office_test" -c "create database office_test"
psql $H -d office_test -f "$D/stub.sql"
# pgvector isn't installed locally: vectors become float8[] (see stub.sql).
# The every-minute notification job (pg_cron + pg_net) only exists on Supabase: skipped here.
for f in "$D"/../migrations/*.sql; do
  case "$f" in *notify_cron*|*pg_net*) continue ;; esac
  sed -e '/create extension if not exists vector/d' -e 's/extensions\.vector(384)/float8[]/g' "$f" | psql $H -d office_test -f -
done
psql $H -d office_test -f "$D/rules.sql"
echo "all checks passed"
