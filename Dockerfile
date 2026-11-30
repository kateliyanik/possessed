# PossessionKit server. Works on any host that runs a container (Fly.io, Render,
# Railway, Cloud Run, a VPS). Rooms live in memory, so run exactly one instance.
FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY kit ./kit
COPY apps ./apps
COPY LICENSE ./
ENV PORT=8787
EXPOSE 8787
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1
CMD ["node", "kit/server/index.js"]
