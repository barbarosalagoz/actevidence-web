# syntax=docker/dockerfile:1
# Multi-arch (linux/amd64, linux/arm64). The build stage runs on the build machine's platform and
# cross-compiles, so arm64 images build without emulation. Build context: the repository root.
FROM --platform=$BUILDPLATFORM docker.io/library/rust:1.101.0-slim-trixie@sha256:80ef3a39857119e38e07dec5b547e64e0834a0454a94786fd3b4addf82d18f97 AS build
ARG TARGETARCH
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc-aarch64-linux-gnu libc6-dev-arm64-cross \
 && rm -rf /var/lib/apt/lists/*
RUN case "$TARGETARCH" in \
      amd64) echo x86_64-unknown-linux-gnu > /rust-target ;; \
      arm64) echo aarch64-unknown-linux-gnu > /rust-target ;; \
      *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac
ENV CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER=aarch64-linux-gnu-gcc \
    CC_aarch64_unknown_linux_gnu=aarch64-linux-gnu-gcc \
    SQLX_OFFLINE=true
WORKDIR /src
COPY db/migrations db/migrations
COPY api api
WORKDIR /src/api
RUN rustup target add "$(cat /rust-target)" \
 && cargo build --release --locked --target "$(cat /rust-target)" \
 && cp "target/$(cat /rust-target)/release/actevidence-api" /actevidence-api

# Distroless: no shell, no package manager; runs as the unprivileged "nonroot" user (65532).
FROM gcr.io/distroless/cc-debian13:nonroot@sha256:e792ab3d241a468a4fd7519ddbbebe66b49b5f365771716ea688ad40b6c6f1c2
COPY --from=build /actevidence-api /usr/local/bin/actevidence-api
USER 65532:65532
EXPOSE 8080 8081
HEALTHCHECK --interval=15s --timeout=5s --retries=3 CMD ["/usr/local/bin/actevidence-api", "probe"]
ENTRYPOINT ["/usr/local/bin/actevidence-api"]
CMD ["serve"]
