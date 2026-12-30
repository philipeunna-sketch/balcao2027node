FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY . .
RUN npm ci --no-audit --no-fund
ARG SITE_URL=http://localhost:3000
ENV SITE_URL=$SITE_URL NEXT_PUBLIC_SITE_URL=$SITE_URL APP_RUNTIME=node
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production APP_RUNTIME=node PORT=3000 HOSTNAME=0.0.0.0 MEDIA_STORAGE_DIR=/data/media
COPY --from=builder --chown=node:node /app /app
RUN mkdir -p /data/media && chown -R node:node /data
USER node
EXPOSE 3000
VOLUME ["/data"]
CMD ["npm","start"]
