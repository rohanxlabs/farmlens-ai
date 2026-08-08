# ─── Stage 1: build client ────────────────────────────────────────────────────
FROM node:20-alpine AS client-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ─── Stage 2: build server ────────────────────────────────────────────────────
FROM node:20-alpine AS server-build
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci
COPY server/ ./
RUN npm run build

# ─── Stage 3: production image ────────────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

# Copy compiled server
COPY --from=server-build /app/server/dist ./server/dist
COPY --from=server-build /app/server/node_modules ./server/node_modules
COPY --from=server-build /app/server/package.json ./server/package.json

# Copy compiled React app — served as static files by Express in production
COPY --from=client-build /app/client/dist ./client/dist

# Tell the server where to find the React build
ENV NODE_ENV=production
ENV CLIENT_DIST_PATH=/app/client/dist
ENV PORT=5000

EXPOSE 5000

CMD ["node", "server/dist/index.js"]
