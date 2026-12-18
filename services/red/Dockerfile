FROM python:3.12-slim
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
EXPOSE 8003
CMD ["uvicorn", "zehirr_red.app:app", "--host", "0.0.0.0", "--port", "8003"]
