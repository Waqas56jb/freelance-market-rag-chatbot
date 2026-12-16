# One Cloud Run image: the API server, widget.js and test pages (server/public), the admin panel (/admin) and the
# chat demo (/demo). No secrets are copied in: they come from Secret Manager at run time. Build context: repo root.

# 1) Build the admin panel and the chat demo. They call the API on the same address ("/").
FROM node:24-alpine AS web
WORKDIR /src
COPY admin/package.json admin/package-lock.json admin/
COPY client/package.json client/package-lock.json client/
RUN cd admin && npm ci --no-audit --no-fund && cd ../client && npm ci --no-audit --no-fund
COPY admin admin
COPY client client
RUN cd admin && VITE_API_URL=/ VITE_MARKET=au npx vite build --base /admin/ \
 && cd ../client && VITE_API_URL=/ VITE_MARKET=au npx vite build --base /demo/

# 2) The server: production packages only.
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/src src
COPY server/public public
COPY server/scripts/crawl-job.js scripts/crawl-job.js
COPY --from=web /src/admin/dist static/admin
COPY --from=web /src/client/dist static/demo
USER node
EXPOSE 8080
CMD ["node", "src/index.js"]
