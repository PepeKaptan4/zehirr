FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
# Exact versions, the same as the victim's uv.lock.
RUN pip install --no-cache-dir "fastapi==0.168.1" "uvicorn==0.57.0"
COPY app.py policy.toml ./
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin zehirr
USER 10001
EXPOSE 8011
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8011"]
