#!/bin/sh
# Apply every migration to a fresh local database and run the rule checks. Needs Postgres 16 on port 5433.
set -e
H="-h /tmp/pgd -p 5433 -U postgres -v ON_ERROR_STOP=1 -q"
D=$(dirname "$0")
psql $H -c "drop database if exists office_test" -c "create database office_test"
psql $H -d office_test -f "$D/stub.sql"
for f in "$D"/../migrations/*.sql; do psql $H -d office_test -f "$f"; done
psql $H -d office_test -f "$D/rules.sql"
echo "all checks passed"
