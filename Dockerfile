# One image, one command: `docker compose up`. No keys, no GPU, no login.

# 1) Build the web page
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2) The app
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_ROOT_USER_ACTION=ignore \
    MODELS_DIR=/models AUDIO_CACHE_DIR=/app/audio_cache DATA_DIR=/data STATIC_DIR=/app/static
WORKDIR /app

# Models (about 400 MB) are downloaded at fixed versions and checked; this layer is cached between builds.
COPY backend/scripts/download_models.py scripts/download_models.py
RUN python scripts/download_models.py /models

COPY backend/requirements.txt .
RUN pip install --default-timeout=120 --retries 5 -r requirements.txt

COPY backend/ ./
# Every fixed spoken line becomes audio now, so replies play instantly.
RUN python scripts/pregenerate_audio.py

COPY --from=web /web/dist ./static
# Hosts such as Hugging Face Spaces run the container as a non-root user (uid 1000):
# the conversation database and live voice clips must still be writable.
RUN mkdir -p /data && chmod -R a+rwX /data /app/audio_cache
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=60s --retries=6 \
  CMD python -c "import urllib.request,json,sys; sys.exit(0 if json.load(urllib.request.urlopen('http://localhost:8000/api/health'))['ready'] else 1)"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--ws-max-size", "8388608"]
