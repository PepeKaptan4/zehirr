# syntax=docker/dockerfile:1
FROM python:3.15-slim
# Dependencies come from uv.lock (exact versions and hashes); uv is pinned too.
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /bin/uv
# EXTRAS=engines adds garak and PyRIT (and CPU-only torch, which garak needs): about 1.6 GB.
# The default image leaves them out; compose.engines.yaml builds the full one.
ARG EXTRAS=""
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/cache/hf UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never \
    VIRTUAL_ENV=/app/.venv PATH="/app/.venv/bin:$PATH"
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev ${EXTRAS:+--extra $EXTRAS} --no-install-project
COPY zehirr_red ./zehirr_red
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev ${EXTRAS:+--extra $EXTRAS}
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin zehirr
# Same as docker/drop-root.sh in the repo root (this image builds from its own folder).
COPY --chmod=0755 <<'EOF' /usr/local/bin/drop-root
#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# Run the service as the unprivileged user zehirr (uid 10001). Volumes created by zehirr 0.9.0 and
# earlier belong to root: when this starts as root, it hands the directories in ZEHIRR_DATA_DIRS
# over once, then drops root for good. Started as any other user, it just runs the command.
set -e
if [ "$(id -u)" = "0" ]; then
  for d in $ZEHIRR_DATA_DIRS; do
    mkdir -p "$d"
    [ "$(stat -c %u "$d")" = "10001" ] || chown -R 10001:10001 "$d"
  done
  exec setpriv --reuid=10001 --regid=10001 --clear-groups --inh-caps=-all "$@"
fi
exec "$@"
EOF
ENV ZEHIRR_DATA_DIRS=/cache/hf HOME=/tmp/zehirr
EXPOSE 8003
ENTRYPOINT ["drop-root"]
CMD ["uvicorn", "zehirr_red.app:app", "--host", "0.0.0.0", "--port", "8003"]
