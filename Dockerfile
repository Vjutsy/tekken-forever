# Runtime image: Bun on distroless, no shell, no package manager, no build step.
# Expects prebuilt output in out/ (made in the cloud by .github/workflows/docker.yml,
# or locally by `make dist`):
#   out/server.js  — the lobby server bundled by `bun build` (ws included)
#   out/public/    — the built game (client/dist)
# The server serves the game and the WebSocket lobby on one port (8080 inside).
ARG BUN_IMAGE=oven/bun:distroless
FROM ${BUN_IMAGE}

WORKDIR /app
COPY --chown=nonroot:nonroot out/server.js ./server.js
COPY --chown=nonroot:nonroot out/public ./public

ENV NODE_ENV=production \
    PORT=8080 \
    STATIC_DIR=/app/public

USER nonroot
EXPOSE 8080

# No curl in distroless: Bun itself checks /health.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["/usr/local/bin/bun", "-e", "fetch('http://127.0.0.1:8080/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# The base image's entrypoint is bun.
CMD ["server.js"]
