#!/bin/sh
set -eu
version=v1.9.8
archive=82d509b2712e866a9451d555ef3b1b7c9755c293905b6c4ae154d493b05ca458
python=sha256:608ead88b4be5e5f73e861b3fc7cc07076c9565a907051140a252e4d7be36534

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
curl -fsSL --retry 3 "https://codeberg.org/rimu/pyfedi/archive/$version.tar.gz" -o source.tar.gz
echo "$archive  source.tar.gz" | sha256sum -c -
tar xzf source.tar.gz

# Keep upstream's runtime and executable scripts. Pin both base stages,
# combine redundant layers and seed named volumes with the image user's UID.
sed -e "s|python:3.13-slim |python:3.13-slim@$python |g" \
    -e 's|pip install -r /tmp/requirements.txt|& gunicorn|' \
    -e '/^RUN --mount=type=cache.*slim \\$/N; /pip install gunicorn/d' \
    -e '/^RUN chmod/d' \
    -e 's|^RUN pybabel.*|RUN install -d -o python -g python app/static/media app/static/tmp logs \&\& (pybabel compile -d app/translations \|\| true)|' \
    pyfedi/Dockerfile > Dockerfile
docker build -f Dockerfile --target runtime -t "piefed:$version" pyfedi
