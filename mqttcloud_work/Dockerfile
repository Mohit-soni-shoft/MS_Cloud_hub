# ---- 1) build the website (Next.js -> static files) ----
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2) backend + website in one service ----
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=web /web/out ./static
# SQLite lives here when no DATABASE_URL is given (mount a Render Disk at /data)
ENV DATABASE_URL=sqlite:////data/industrial_cloud.db
RUN mkdir -p /data
EXPOSE 10000
# ONE worker only: the MQTT subscribers run inside this process
CMD ["sh","-c","uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000}"]
