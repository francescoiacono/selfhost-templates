# syntax=docker/dockerfile:1
# PieFed v1.9.8, AGPL-3.0-or-later. See README for source and distribution.
FROM python:3.13-slim@sha256:608ead88b4be5e5f73e861b3fc7cc07076c9565a907051140a252e4d7be36534
ARG TARGETARCH
ENV PATH="/venv/bin:$PATH" FLASK_APP=pyfedi.py PYTHONDONTWRITEBYTECODE=1
WORKDIR /app

# The CA secret is optional for builders behind an HTTPS inspection proxy.
RUN --mount=type=secret,id=ca set -eu; \
    if [ -f /run/secrets/ca ]; then export CURL_CA_BUNDLE=/run/secrets/ca PIP_CERT=/run/secrets/ca; fi; \
    apt-get update; \
    apt-get install -y --no-install-recommends gcc libc6-dev libpq-dev pkg-config \
        ca-certificates curl tini nginx libpq5 tesseract-ocr tesseract-ocr-eng; \
    curl -fsSL --retry 3 https://codeberg.org/rimu/pyfedi/archive/v1.9.8.tar.gz -o /tmp/piefed.tar.gz; \
    echo "82d509b2712e866a9451d555ef3b1b7c9755c293905b6c4ae154d493b05ca458  /tmp/piefed.tar.gz" | sha256sum -c -; \
    tar xzf /tmp/piefed.tar.gz --strip-components=1; \
    curl -fsSL --retry 3 "https://github.com/aptible/supercronic/releases/download/v0.2.49/supercronic-linux-${TARGETARCH}" -o /usr/local/bin/supercronic; \
    case "$TARGETARCH" in \
      amd64) sum=e63c11a9726b775a6a11801e81af4f3fb926aa68 ;; \
      arm64) sum=0b6c5bb743e0b0dafed1132198c81807927ac413 ;; \
      *) exit 1 ;; \
    esac; \
    echo "$sum  /usr/local/bin/supercronic" | sha1sum -c -; \
    chmod 755 /usr/local/bin/supercronic; \
    python -m venv /venv; \
    pip install --no-cache-dir -r requirements.txt gunicorn==27.0.1; \
    pybabel compile -d app/translations || true; \
    apt-get purge -y --auto-remove gcc libc6-dev libpq-dev pkg-config; \
    rm -rf /var/lib/apt/lists/* /tmp/piefed.tar.gz; \
    useradd --create-home python; \
    ln -s /data/media app/static/media; \
    ln -s /data/tmp app/static/tmp; \
    ln -s /data/logs logs

COPY --chmod=755 runtime/ /opt/railway/
LABEL org.opencontainers.image.source="https://github.com/francescoiacono/selfhost-templates" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later"
ENTRYPOINT ["/usr/bin/tini", "-g", "--", "/bin/bash", "/opt/railway/start.sh"]
