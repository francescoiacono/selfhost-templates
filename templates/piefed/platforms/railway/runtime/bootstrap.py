"""Serialize migrations and feed first-run inputs to PieFed's own CLI."""
import hashlib
import os
import re
import subprocess
import time
from pathlib import Path

import psycopg2
import redis

state = Path("/data/state/identity")
domain = os.environ["SERVER_NAME"]
admin = os.environ.pop("INITIAL_ADMIN_NAME", "")
email = os.environ.pop("INITIAL_ADMIN_EMAIL", "")
password = os.environ.pop("INITIAL_ADMIN_PASSWORD", "")


def connect():
    cache = redis.Redis.from_url(os.environ["CACHE_REDIS_URL"], socket_connect_timeout=3,
                                 socket_timeout=3)
    for _ in range(40):
        try:
            cache.ping()
            return psycopg2.connect(user="piefed", dbname="piefed", connect_timeout=3)
        except (psycopg2.OperationalError, redis.RedisError):
            time.sleep(2)
    raise SystemExit("Private database or Redis unavailable")


def identity(cursor):
    cursor.execute("SELECT domain FROM instance WHERE id=1")
    if cursor.fetchone() != (domain,):
        raise SystemExit("Refusing a change of site domain")
    cursor.execute("SELECT public_key FROM site WHERE id=1")
    return hashlib.sha256(cursor.fetchone()[0].encode()).hexdigest()


def initialize():
    # This release uses input twice and pwinput once. No passwords in argv or logs.
    from pyfedi import app, cli

    answers = iter([admin, email])
    cli.input = lambda prompt: next(answers)
    cli.pwinput = lambda prompt: password
    with app.app_context():
        app.cli.commands["init-db"].main(args=[], standalone_mode=False)


connection = connect()
connection.autocommit = True
with connection.cursor() as cur:
    cur.execute("SELECT pg_try_advisory_lock(5749241)")
    if not cur.fetchone()[0]:
        raise SystemExit("Another deployment is migrating this database")
    # Include custom schemas so a changed search_path cannot hide existing tables.
    cur.execute("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
                "WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'")
    fresh = cur.fetchone()[0] == 0
    if fresh:
        if os.environ.get("PIEFED_PUBLIC_HOST"):
            raise SystemExit("Bootstrap requires closed ingress")
        if state.exists() or any(Path("/data/media").iterdir()):
            raise SystemExit("Refusing empty database with existing application state")
        if (not re.fullmatch(r"[a-z][a-z0-9_]{2,29}", admin)
                or not re.fullmatch(r"[^@\s]+@[^@\s]+", email)
                or not 20 <= len(password.encode()) <= 72 or password.strip() != password):
            raise SystemExit("Set valid INITIAL_ADMIN_NAME, INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD")
    elif not state.exists() or state.read_text() != identity(cur):
        raise SystemExit("Incomplete setup or mismatched volume. Restore a matched backup")

    subprocess.run(["flask", "db", "upgrade"], check=True)
    if fresh:
        # init-db drops tables. Only call it for the empty schema observed above.
        initialize()
        cur.execute("SELECT 1 FROM user_role JOIN role ON role.id=role_id "
                    "WHERE user_id=1 AND name='Admin'")
        if not cur.fetchone():
            raise SystemExit("Admin setup incomplete")
        with state.open("x") as marker:
            marker.write(identity(cur))
connection.close()
