FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/cache/hf PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
# garak depends on torch; install the CPU build first so pip does not pull CUDA wheels.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install torch --index-url https://download.pytorch.org/whl/cpu
COPY pyproject.toml ./
COPY zehirr_red ./zehirr_red
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install ".[engines]"
EXPOSE 8003
CMD ["uvicorn", "zehirr_red.app:app", "--host", "0.0.0.0", "--port", "8003"]
