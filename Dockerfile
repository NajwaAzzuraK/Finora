# Build the existing Vite frontend from the user's complete Finora project root.
FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_GOOGLE_CLIENT_ID=
ARG VITE_GOOGLE_API_KEY=
ARG VITE_GOOGLE_APP_ID=
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID \
    VITE_GOOGLE_API_KEY=$VITE_GOOGLE_API_KEY \
    VITE_GOOGLE_APP_ID=$VITE_GOOGLE_APP_ID
RUN npm run build

# Runtime image: only the compiled UI and FastAPI backend are copied forward.
FROM python:3.13-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/tmp \
    XDG_CACHE_HOME=/tmp/.cache \
    TMPDIR=/tmp \
    FINORA_SERVE_UI=1
WORKDIR /app
COPY backend ./backend
COPY --from=frontend /app/dist ./dist
RUN pip install --no-cache-dir -r backend/requirements.txt \
    && groupadd --gid 10001 finora \
    && useradd --uid 10001 --gid finora --no-create-home --shell /usr/sbin/nologin finora \
    && mkdir -p /data \
    && chown -R finora:finora /data /app
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "main:app", "--app-dir", "backend", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips=*"]
