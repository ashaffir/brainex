FROM python:3.12-slim AS api
WORKDIR /app
RUN mkdir /data && chown 65532:65532 /data
COPY server.py ./
USER 65532:65532
CMD ["python", "-B", "server.py"]

FROM caddy:2 AS web
COPY Caddyfile /etc/caddy/Caddyfile

WORKDIR /srv
COPY index.html games.js app.js dashboard.js style.css ./
COPY VERSION.md /tmp/VERSION.md
RUN set -eu; \
    version="$(cat /tmp/VERSION.md)"; \
    for file in *.js *.css; do \
      target="${file%.*}.$version.${file##*.}"; \
      cp "$file" "$target"; \
      sed -i "s|\"$file\"|\"$target\"|g" index.html; \
      grep -Fq "\"$target\"" index.html; \
    done
COPY assets/ ./assets/

USER 65532:65532
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile"]
