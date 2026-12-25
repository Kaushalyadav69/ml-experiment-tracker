# Runs the whole website on any host that takes a Dockerfile. Vercel does not use this file.
#   docker build -t ml-tracker .
#   docker run -p 8000:8000 -v ml-tracker:/data ml-tracker
FROM node:24-slim AS pages
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py ./
COPY api/ api/
COPY mltrack/ mltrack/
COPY --from=pages /app/web/dist web/dist
RUN useradd --create-home app && mkdir /data && chown app /data
USER app
# Set DATABASE_URL to use PostgreSQL. Without it, everything is kept in /data/site.db.
ENV HOST=0.0.0.0 PORT=8000 MLTRACK_SITE_DB=/data/site.db
VOLUME /data
EXPOSE 8000
CMD ["python", "server.py"]
