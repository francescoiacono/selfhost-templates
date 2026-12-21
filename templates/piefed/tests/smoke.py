"""Run against a new, isolated Compose project. Requires a local Docker daemon."""
import json
import os
import pty
import secrets
import select
import socket
import subprocess
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

root = Path(__file__).resolve().parents[1]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    host = "127.0.0.1:%d" % sock.getsockname()[1]

# Ignore local deployment settings, override files and project names.
env = {k: v for k, v in os.environ.items() if not k.startswith(("COMPOSE_", "MAIL_"))}
env.update(COMPOSE_PROJECT_NAME="pf-test-" + secrets.token_hex(8),
           COMPOSE_FILE=str(root / "compose.yaml"), COMPOSE_DISABLE_ENV_FILE="1",
           WEB_PORT=host.split(":")[1], NOTIFICATIONS_PORT="0", SERVER_NAME=host,
           POSTGRES_PASSWORD=secrets.token_hex(32), SECRET_KEY=secrets.token_hex(32),
           GUNICORN_WORKERS="1", CELERY_CONCURRENCY="1")
password = secrets.token_hex(24)


def compose(*args, capture=False):
    return subprocess.run(["docker", "compose", *args], cwd=root, env=env, check=True,
                          stdout=subprocess.PIPE if capture else None, text=True).stdout


def setup():
    # pwinput reads individual keystrokes from a terminal. Never log credentials.
    master, slave = pty.openpty()
    proc = subprocess.Popen(["scripts/setup.sh"], cwd=root, env=env,
                            stdin=slave, stdout=slave, stderr=slave)
    os.close(slave)
    output = b""
    try:
        prompts = [(b"Admin user name", "operator"), (b"Admin email", "operator@example.org"),
                   (b"Admin password", password)]
        deadline = time.monotonic() + 300
        while select.select([master], [], [], max(0, deadline - time.monotonic()))[0]:
            try:
                data = os.read(master, 8192)
            except OSError:
                break
            if not data:
                break
            output += data
            if prompts and prompts[0][0] in output:
                _, answer = prompts.pop(0)
                # pwinput switches the TTY to raw mode for each character.
                time.sleep(0.3)
                for char in answer + "\r":
                    os.write(master, char.encode())
                    time.sleep(0.05)
        if proc.wait(timeout=10) or prompts:
            details = output.split(b"Admin password")[0].decode(errors="replace")
            raise RuntimeError(details[-2000:])
    finally:
        os.close(master)
        if proc.poll() is None:
            proc.kill()
            proc.wait()


def api(path, data=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request("http://" + host + "/api/alpha/" + path,
                      json.dumps(data).encode() if data else None, headers)
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def sql(query):
    return compose("exec", "-T", "db", "psql", "-U", "piefed", "-Atc", query,
                   capture=True).strip()


def login():
    return api("user/login", dict(username="operator", password=password))["jwt"]


def smoke():
    compose("config", "--quiet")
    setup()
    repeated = subprocess.run(["scripts/setup.sh"], cwd=root, env=env, stdin=subprocess.DEVNULL,
                              capture_output=True, text=True, timeout=180)
    if not repeated.returncode or "Refusing init-db" not in repeated.stderr + repeated.stdout:
        raise RuntimeError("Setup did not refuse a populated database")
    print("Administrator initialized and repeated setup refused", flush=True)
    ready = ("up", "-d", "--wait", "--wait-timeout", "300")
    compose(*ready)
    for service in ("db", "redis"):
        cid = compose("ps", "-q", service, capture=True).strip()
        assert not subprocess.check_output(["docker", "port", cid]).strip()
    assert sql("SELECT name FROM role JOIN user_role ON role.id=role_id WHERE user_id=1") == "Admin"
    try:
        api("user/login", dict(username="operator", password=secrets.token_hex(24)))
    except HTTPError as error:
        assert error.code in (400, 401, 403)
    else:
        raise AssertionError("Incorrect password accepted")
    token = login()
    community = api("community", dict(name="smoketest", title="Smoke test", local_only=True),
                    token)["community_view"]["community"]
    post = api("post", dict(community_id=community["id"], title="Persistent test post",
                            body="Hello from PieFed"), token)["post_view"]["post"]
    compose("exec", "-T", "web", "touch", "app/static/media/smoke")
    compose("exec", "-T", "redis", "redis-cli", "set", "smoke", "ok")
    # A real maintenance task, with a verifiable effect in the disposable DB.
    sql("INSERT INTO send_queue (actor, created, send_after) "
        "VALUES ('smoke', now() - interval '2 years', now() + interval '1 year')")
    compose("exec", "-T", "worker", "celery", "-A", "celery_worker_docker.celery",
            "call", "app.shared.tasks.maintenance.cleanup_send_queue")
    cron = "SELECT last_run FROM cron_job_log WHERE name='send_queue'"
    before = sql(cron)
    for _ in range(45):
        if sql(cron) != before and sql("SELECT count(*) FROM send_queue WHERE actor='smoke'") == "0":
            break
        time.sleep(2)
    else:
        raise RuntimeError("Cron or worker did not finish")
    print("Authentication, posting, worker and cron passed", flush=True)
    compose("ps")
    compose("stats", "--no-stream")
    for action in ("restart", "down"):
        compose(action)
        compose(*ready)
        saved = api("post?id=%d" % post["id"], token=login())["post_view"]["post"]
        assert saved["title"] == post["title"] and saved["community_id"] == community["id"]
        compose("exec", "-T", "worker", "test", "-f", "app/static/media/smoke")
        assert compose("exec", "-T", "redis", "redis-cli", "get", "smoke", capture=True).strip() == "ok"
        print(action, "persistence passed", flush=True)


if __name__ == "__main__":
    try:
        smoke()
    finally:
        compose("down", "--volumes", "--remove-orphans")
