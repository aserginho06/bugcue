FROM node:24.16.0-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build
COPY . .
RUN npm run server:build && npm run build

FROM dependencies AS production-dependencies
RUN npm prune --omit=dev && npm cache clean --force

FROM node:24.16.0-bookworm-slim AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0
WORKDIR /app
COPY --from=production-dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json ./
COPY --from=build --chown=node:node /app/server-dist ./server-dist
COPY --from=build --chown=node:node /app/server/drizzle-postgres ./server/drizzle-postgres
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3001
CMD ["sh", "-c", "npm run db:migrate:prod && npm run server:start"]
