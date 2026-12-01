# syntax=docker/dockerfile:1
# Single deployable image: FastAPI backend + exported Expo web app served from the same origin.

# ---------- Stage 1: build the Expo web app ----------
FROM node:22-bookworm-slim AS web
WORKDIR /src/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
# Web build talks to the backend on the same origin under /api (no CORS, no hard-coded host).
ENV EXPO_PUBLIC_USE_MOCKS=false \
    EXPO_PUBLIC_API_URL=/api \
    NODE_ENV=production
RUN npx expo export --platform web --output-dir dist

# ---------- Stage 2: Python runtime ----------
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    APP_ENV=production \
    USE_MOCKS=false \
    WEB_DIST_DIR=/app/web \
    PORT=8000
WORKDIR /app

COPY backend/requirements.txt .
RUN pip install -r requirements.txt

COPY backend/ ./
COPY --from=web /src/mobile/dist /app/web

# Run as an unprivileged user.
RUN useradd --create-home --uid 10001 appuser && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/api/health', timeout=4)" || exit 1

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --no-server-header"]
