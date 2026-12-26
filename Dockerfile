# Production image: builds the website, then runs the API, which also serves the site.
# Built by deploy/docker-compose.yml; see deploy/README.md.

# ---- build the website ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# VITE_* values are baked into the browser bundle at build time. They are public by design
# (Auth0 SPA settings); never pass secrets here.
ARG VITE_authDomain
ARG VITE_authClientID
ARG VITE_redirectURL
ARG VITE_authApiAudience
ARG VITE_axiosBaseUrl=/api
# the commit and build time, shown in Settings (and served by /api/version)
ARG APP_VERSION=dev
ARG BUILD_TIME=
ENV VITE_APP_VERSION=$APP_VERSION \
    VITE_BUILD_TIME=$BUILD_TIME \
    VITE_authDomain=$VITE_authDomain \
    VITE_authClientID=$VITE_authClientID \
    VITE_redirectURL=$VITE_redirectURL \
    VITE_authApiAudience=$VITE_authApiAudience \
    VITE_axiosBaseUrl=$VITE_axiosBaseUrl
RUN npm run build

# ---- runtime ----
FROM node:22-alpine
ARG APP_VERSION=dev
ARG BUILD_TIME=
ENV APP_VERSION=$APP_VERSION \
    BUILD_TIME=$BUILD_TIME \
    NODE_ENV=production \
    PORT=3000 \
    STATIC_DIR=/app/dist
# Small servers: clean up memory sooner instead of letting it grow with every burst of
# requests. The app normally uses well under half of this limit.
ENV NODE_OPTIONS="--max-old-space-size=256 --max-semi-space-size=4"
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY app.js server.js db-connections.js ./
COPY api ./api
COPY shared ./shared
COPY scripts/migrate.js scripts/connect.js ./scripts/
COPY db/migrations ./db/migrations
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
# apply any new database migrations, then start
CMD ["sh", "-c", "node scripts/migrate.js && exec node server.js"]
