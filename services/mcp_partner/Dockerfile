FROM python:3.12-slim
# Dependencies come from uv.lock (exact versions and hashes); uv is pinned too.
COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never \
    VIRTUAL_ENV=/app/.venv PATH="/app/.venv/bin:$PATH"
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project
COPY zehirr_mcp_partner ./zehirr_mcp_partner
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin zehirr
USER 10001
EXPOSE 8004
CMD ["python", "-m", "zehirr_mcp_partner.server"]
