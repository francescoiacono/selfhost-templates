"""Resolve a single canonical Railway endpoint before starting PieFed."""
import os
import re


def resolve(env):
    host = env.get("RAILWAY_PUBLIC_DOMAIN", "")
    labels = host.split(".")
    if (len(host) > 253 or len(labels) < 2 or not re.fullmatch(r"[a-z]{2,63}", labels[-1])
            or any(not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                   for label in labels)):
        raise SystemExit("Missing or invalid RAILWAY_PUBLIC_DOMAIN")

    if ("SERVER_NAME" in env and env["SERVER_NAME"] != host
            or env.get("PIEFED_PUBLIC_HOST") not in (None, "", host)):
        raise SystemExit("Hostname does not match the selected public endpoint")

    generated = len(labels) == 4 and labels[1:] == ["up", "railway", "app"]
    if not generated and ("SERVER_NAME" not in env or host == "railway.app" or host.endswith(".railway.app")):
        raise SystemExit("Expected a generated Railway endpoint or an explicit custom domain")
    if (labels[-1] in {"invalid", "example", "localhost", "internal", "local", "test"}
            or ".".join(labels[-2:]) in {"example.com", "example.org", "example.net"}
            or labels[0] in {"example", "placeholder", "changeme", "your-domain"}):
        raise SystemExit("Refusing reserved or placeholder hostname")
    if env.get("PIEFED_PUBLIC_HOST") and any(key.startswith("INITIAL_ADMIN_") for key in env):
        raise SystemExit("Remove bootstrap variables before opening ingress")
    return host


if __name__ == "__main__":
    print(resolve(os.environ))
