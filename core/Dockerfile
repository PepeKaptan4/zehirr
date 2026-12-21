# syntax=docker/dockerfile:1
# Build context: repository root (needs core/ and dashboard/).
FROM rust:1-slim AS build
WORKDIR /src
COPY core/Cargo.toml core/Cargo.lock ./
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release --locked && rm -rf src
COPY core/src ./src
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    touch src/main.rs && cargo build --release --locked && cp target/release/zehirr-core /zehirr-core

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /zehirr-core /usr/local/bin/zehirr-core
COPY dashboard /srv/dashboard
RUN useradd --system --uid 10001 --user-group --no-create-home --shell /usr/sbin/nologin zehirr
COPY --chmod=0755 docker/drop-root.sh /usr/local/bin/drop-root
ENV DASHBOARD_DIR=/srv/dashboard DB_PATH=/data/zehirr.db PORT=8080 ZEHIRR_DATA_DIRS=/data
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["drop-root"]
CMD ["zehirr-core"]
