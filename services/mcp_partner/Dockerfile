FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY pyproject.toml ./
COPY zehirr_mcp_partner ./zehirr_mcp_partner
RUN pip install --no-cache-dir .
EXPOSE 8004
CMD ["python", "-m", "zehirr_mcp_partner.server"]
