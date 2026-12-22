#!/bin/bash
set -euo pipefail
umask 027
if (( EUID == 0 )); then
    # Railway attaches a root-owned filesystem at runtime. Never chown recursively.
    grep -q ' /data ' /proc/self/mountinfo || { echo "Missing /data mount" >&2; exit 1; }
    for dir in /data/{media,tmp,logs,state}; do
        [[ ! -L $dir ]] || exit 1
        install -d -m 750 -o python -g python "$dir"
    done
    export HOME=/home/python
    exec setpriv --reuid=python --regid=python --clear-groups --no-new-privs bash "$0"
fi

SERVER_NAME=$(python /opt/railway/hostname.py)
export SERVER_NAME
: "${PORT:?}" "${PGHOST:?}" "${REDIS_HOST:?}" "${SECRET_KEY:?}"
[[ $PORT =~ ^[0-9]+$ && $PORT -ge 1024 && $PORT -le 65535 ]]
[[ $PGPASSWORD =~ ^[a-f0-9]{64}$ && $REDIS_PASSWORD =~ ^[a-f0-9]{64}$ && ${#SECRET_KEY} -ge 32 ]]
export DATABASE_URL="postgresql+psycopg2://piefed:$PGPASSWORD@$PGHOST:5432/piefed"
export CACHE_TYPE=RedisCache CACHE_REDIS_URL="redis://:$REDIS_PASSWORD@$REDIS_HOST:6379/0"
export CELERY_BROKER_URL="redis://:$REDIS_PASSWORD@$REDIS_HOST:6379/1"
export HTTP_PROTOCOL=https ENABLE_ALPHA_API=true CORS_ALLOW_ORIGIN="https://$SERVER_NAME"
export PYTHONPATH=/app
exec 9>/data/state/lock
flock -n 9 || { echo "Volume already in use" >&2; exit 1; }
python /opt/railway/bootstrap.py
unset INITIAL_ADMIN_NAME INITIAL_ADMIN_EMAIL INITIAL_ADMIN_PASSWORD PGPASSWORD REDIS_PASSWORD

# Same Gunicorn configuration, queues and schedule as the upstream entrypoints.
# Keep the ID-based event stream private until it has an authorization gate.
trap 'kill -TERM $(jobs -pr) 2>/dev/null || true; wait || true' EXIT
trap 'exit 0' TERM INT
gunicorn --config gunicorn.conf.py --bind 127.0.0.1:5000 --preload pyfedi:app &
./entrypoint_celery.sh &
uvicorn fastapi_server:app --host 127.0.0.1 --port 8000 &
supercronic -quiet -no-reap /app/docker.cron &

# Never start ingress if a dependency or child fails during bootstrap.
for attempt in {1..20}; do
    [[ $(jobs -pr | wc -l) == 4 ]] || exit 1
    if curl -fsS --max-time 3 http://127.0.0.1:5000/health >/dev/null &&
       curl -fsS --max-time 3 http://127.0.0.1:8000/health | grep -qw connected &&
       timeout 20 celery -A celery_worker_docker.celery inspect ping -d "celery@$HOSTNAME" --timeout=4; then
        route='return 503'
        if [[ ${PIEFED_PUBLIC_HOST:-} == "$SERVER_NAME" ]]; then
            route='proxy_pass http://127.0.0.1:5000'
        fi
        sed -e "s/@PORT@/$PORT/g" -e "s/@DOMAIN@/$SERVER_NAME/g" -e "s|@ROUTE@|$route|" \
            /opt/railway/nginx.conf >/tmp/piefed.conf
        nginx -c /tmp/piefed.conf -g 'daemon off;' &
        wait -n || true
        echo "A required process exited" >&2
        exit 1
    fi
    sleep 2
done
echo "Readiness timed out" >&2
exit 1
