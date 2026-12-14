FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/cache/hf PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app
# CPU-only torch keeps the image far smaller than the default CUDA wheels.
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install torch --index-url https://download.pytorch.org/whl/cpu
COPY pyproject.toml ./
COPY zehirr_blue ./zehirr_blue
RUN --mount=type=cache,target=/root/.cache/pip \
    pip install ".[ml]" && python -m spacy download en_core_web_sm
EXPOSE 8002
CMD ["uvicorn", "zehirr_blue.app:app", "--host", "0.0.0.0", "--port", "8002"]
