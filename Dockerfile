FROM --platform=$BUILDPLATFORM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
COPY public ./public
RUN npm run build && npm prune --omit=dev && mkdir /app/data

FROM node:24-bookworm-slim
LABEL org.opencontainers.image.source="https://github.com/gottschalkfelix4-source/smart-streamer"
WORKDIR /app
ENV HOST=0.0.0.0 PORT=3210 NODE_ENV=production
COPY --from=build --chown=1000:1000 /app/data/ ./data/
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server
USER node
EXPOSE 3210
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node","-e","require('node:fs').accessSync(process.env.DATA_DIR || 'data', 2);fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","server/index.js"]
