#!/bin/sh
# Recreate a clean local database and apply the stub plus every migration.
set -e
P="psql -h /tmp -p 55432 -U postgres -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists kestrel_test" -c "create database kestrel_test"
$P -d kestrel_test -f "$(dirname "$0")/supabase_stub.sql"
for f in "$(dirname "$0")"/../supabase/migrations/*.sql; do echo "applying $(basename "$f")"; $P -d kestrel_test -f "$f"; done
