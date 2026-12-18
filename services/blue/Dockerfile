FROM python:3.12-slim
# Dependencies come from uv.lock (exact versions and hashes), CPU-only torch and the spaCy
# model included; uv is pinned too.
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/cache/hf UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never \
    VIRTUAL_ENV=/app/.venv PATH="/app/.venv/bin:$PATH"
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --extra ml --no-install-project
COPY zehirr_blue ./zehirr_blue
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --extra ml
EXPOSE 8002
CMD ["uvicorn", "zehirr_blue.app:app", "--host", "0.0.0.0", "--port", "8002"]
