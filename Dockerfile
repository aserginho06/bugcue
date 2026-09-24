FROM node:24.16.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.server.json ./
COPY server ./server
RUN npm run server:build

FROM node:24.16.0-alpine AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/server-dist ./server-dist
COPY --from=build /app/server/drizzle ./server/drizzle
USER node
EXPOSE 3001
CMD ["npm", "run", "server:start"]
