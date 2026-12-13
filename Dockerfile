FROM python:3.12-slim AS api
WORKDIR /app
RUN mkdir /data && chown 65532:65532 /data
COPY server.py ./
USER 65532:65532
CMD ["python", "-B", "server.py"]

FROM caddy:2 AS web
COPY Caddyfile /etc/caddy/Caddyfile

WORKDIR /srv
COPY index.html app.js dashboard.js style.css ./
COPY assets/ ./assets/

USER 65532:65532
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile"]
