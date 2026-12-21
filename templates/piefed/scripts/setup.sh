#!/bin/sh
# Run once, interactively. Compose run does not publish the web ports.
set -eu
cd "$(dirname "$0")/.."
docker compose up -d --wait --wait-timeout 120 db redis
docker compose run --rm --no-deps --entrypoint bash web -ec '
  export FLASK_APP=pyfedi.py
  export PGPASSWORD="${DATABASE_URL#*piefed:}"
  export PGPASSWORD="${PGPASSWORD%@db/piefed}"
  # Serialize setup attempts on the shared volume. init-db drops tables!
  exec 9>logs/setup.lock
  flock -n 9
  tables=$(psql -XAt -h db -U piefed -c "SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()")
  if [ "$tables" != 0 ]; then
    echo "Refusing init-db on a non-empty database." >&2
    exit 1
  fi
  test -t 0 || { echo "Run setup from an interactive terminal." >&2; exit 1; }
  flask db upgrade
  stty -echo
  flask init-db
  test "$(psql -XAt -h db -U piefed -c "SELECT count(*) FROM user_role WHERE user_id = 1")" = 1
'
