"""Executed inside the disposable application container only."""
import os
import signal
import sys
import urllib.request
from pathlib import Path

import redis
from celery import Celery

processes = {}
for path in Path("/proc").glob("[0-9]*/comm"):
    try:
        processes[path.read_text().strip()] = path.parent
    except FileNotFoundError:
        continue

if sys.argv[1] == "stop":
    os.kill(int(processes["uvicorn"].name), signal.SIGTERM)
else:
    for name in ("gunicorn", "uvicorn", "celery", "supercronic", "nginx"):
        assert processes[name].stat().st_uid != 0
        assert b"INITIAL_ADMIN_PASSWORD=" not in (processes[name] / "environ").read_bytes()
    host = os.environ["REDIS_HOST"]
    password = os.environ["REDIS_PASSWORD"]
    cache = redis.Redis(host=host, password=password)
    with urllib.request.urlopen("http://127.0.0.1:8000/notifications/stream?user_id=1", timeout=8) as stream:
        assert stream.readline().strip() == b": connected"
        stream.readline()
        cache.publish("notifications:1", "probe")
        assert stream.readline().strip() == b"data: probe"
    worker = Celery(broker=f"redis://:{password}@{host}:6379/1")
    worker.send_task("app.shared.tasks.maintenance.cleanup_send_queue")
