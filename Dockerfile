# syntax=docker/dockerfile:1

FROM node:26.15.1-bookworm-slim AS client

RUN apt-get update && apt-get install -y --no-install-recommends make && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

COPY Makefile ./
COPY src/proto/tasks.mk ./src/proto/
COPY src/proxy/tasks.mk ./src/proxy/
COPY src/proto/package.json src/proto/package-lock.json ./src/proto/
COPY src/ui/package.json src/ui/package-lock.json ./src/ui/
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    make deps
COPY src/ui/ ./src/ui/
RUN make build-client

FROM golang:1.27.5-bookworm AS go-toolchain

FROM debian:bookworm-slim AS builder

COPY --from=go-toolchain /usr/local/go /usr/local/go
COPY --from=go-toolchain /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
ENV PATH="/usr/local/go/bin:${PATH}"

RUN apt-get update && apt-get install -y --no-install-recommends make gcc libc6-dev && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace

COPY src/server/go.mod src/server/go.sum ./src/server/
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export SSL_CERT_FILE=/run/secrets/proxy_ca; fi; \
    go -C src/server mod download

COPY Makefile ./
COPY src/proto/tasks.mk ./src/proto/
COPY src/proxy/tasks.mk ./src/proxy/
COPY src/server/cmd/ ./src/server/cmd/
COPY src/server/internal/ ./src/server/internal/
COPY --from=client /workspace/src/ui/dist/ ./src/server/internal/ui/dist/
RUN make build-server

# Seed at the same absolute paths used at runtime because the database stores
# absolute document paths, including the paths of deleted sample documents.
FROM builder AS seed
COPY scripts/preview_seed.sh ./scripts/
COPY src/server/test/integration/fixtures/ ./src/server/test/integration/fixtures/
RUN PATH="/workspace:${PATH}" HOME=/tmp/sadoku-home SADOKU_COMMENTS_DIR=/preview/comments \
    sh scripts/preview_seed.sh /preview

FROM gcr.io/distroless/static-debian13:nonroot

ENV HOME=/tmp/sadoku-home \
    SADOKU_COMMENTS_DIR=/tmp/sadoku-comments \
    SADOKU_PREVIEW_ROOT=/preview

WORKDIR /app

COPY --chmod=0755 --from=builder /workspace/sadoku /usr/local/bin/sadoku
COPY --chown=65532:65532 --from=seed /preview/ /preview/
COPY --chown=65532:65532 . /app/

EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/sadoku"]
CMD ["start", "--host", "0.0.0.0", "--no-open", "--no-sync"]
