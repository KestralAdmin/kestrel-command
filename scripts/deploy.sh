#!/usr/bin/env bash
# Deploys Kestrel Command's back end to Supabase and writes web/config.js.
# Run by .github/workflows/deploy.yml. Needs: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, KESTREL_SETUP_CODE, SITE_URL.
set -euo pipefail
: "${SUPABASE_ACCESS_TOKEN:?Add the SUPABASE_ACCESS_TOKEN secret in GitHub (Settings > Secrets and variables > Actions).}"
: "${SUPABASE_PROJECT_REF:?Add the SUPABASE_PROJECT_REF secret in GitHub.}"
: "${KESTREL_SETUP_CODE:?Add the KESTREL_SETUP_CODE secret in GitHub.}"
: "${SITE_URL:?SITE_URL is missing.}"
SITE_URL="${SITE_URL%/}"
API="https://api.supabase.com/v1/projects/${SUPABASE_PROJECT_REF}"
PROJECT_URL="https://${SUPABASE_PROJECT_REF}.supabase.co"
hdr=(-H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" -H "Content-Type: application/json")
sql() { jq -n --arg q "$1" '{query: $q}' | curl -sS --fail-with-body -X POST "${API}/database/query" "${hdr[@]}" --data @-; }

echo "== Database"
sql "create schema if not exists kestrel_meta; create table if not exists kestrel_meta.migrations (name text primary key, applied_at timestamptz not null default now());" > /dev/null
for f in supabase/migrations/*.sql; do
  name="$(basename "$f")"
  done_count="$(sql "select count(*)::int as n from kestrel_meta.migrations where name = '${name}'" | jq -r '.[0].n')"
  if [ "${done_count}" = "0" ]; then
    echo "applying ${name}"
    sql "begin;
$(cat "$f")
insert into kestrel_meta.migrations (name) values ('${name}');
commit;" > /dev/null
  else
    echo "already applied ${name}"
  fi
done

echo "== Sign-in settings"
jq -n --arg s "${SITE_URL}" '{site_url: $s, uri_allow_list: ($s + "/**"), disable_signup: true, mailer_otp_exp: 86400, password_min_length: 10}' \
  | curl -sS --fail-with-body -X PATCH "${API}/config/auth" "${hdr[@]}" --data @- > /dev/null

echo "== Server functions"
CRON_KEY="$(openssl rand -hex 24)"
supabase secrets set --yes --project-ref "${SUPABASE_PROJECT_REF}" SITE_URL="${SITE_URL}" KESTREL_SETUP_CODE="${KESTREL_SETUP_CODE}" CRON_KEY="${CRON_KEY}" > /dev/null
for f in admin hubspot unsubscribe; do supabase functions deploy "$f" --yes --project-ref "${SUPABASE_PROJECT_REF}" --no-verify-jwt; done

echo "== Schedules"
sql "$(sed -e "s|__PROJECT_URL__|${PROJECT_URL}|g" -e "s|__CRON_KEY__|${CRON_KEY}|g" supabase/platform/cron.sql)" > /dev/null

echo "== Website settings"
KEY="$(curl -sS --fail-with-body "${API}/api-keys?reveal=true" "${hdr[@]}" | jq -r '([.[] | select(.type == "publishable")][0].api_key) // ([.[] | select(.name == "anon")][0].api_key) // empty')"
if [ -z "${KEY}" ]; then echo "Couldn't read the project's publishable key." >&2; exit 1; fi
printf 'window.KESTREL = { supabaseUrl: "%s", supabaseKey: "%s", siteUrl: "%s" };\n' "${PROJECT_URL}" "${KEY}" "${SITE_URL}" > web/config.js
echo "Done. Site: ${SITE_URL}"
