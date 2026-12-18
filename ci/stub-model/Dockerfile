FROM python:3.12-slim
RUN pip install --no-cache-dir "fastapi==0.168.1" "uvicorn==0.57.0"
COPY app.py /app/app.py
WORKDIR /app
EXPOSE 11434
HEALTHCHECK --interval=3s --timeout=3s --retries=40 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:11434/')"
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "11434"]
