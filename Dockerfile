# 伺服器版（ballast-server）的映像（F53）：`docker compose -f deploy/server/compose.yml up -d --build`，由 scripts/server_update.sh 呼叫。
# 官方 Node LTS 映像（多架構；ballast-server 是 amd64，在 Apple Silicon 上測試要加 --platform linux/amd64）。只裝執行需要的套件，用非 root 使用者跑。
FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node . .

# 這次建置的 commit（scripts/server_update.sh 傳入），/api/ai、/api/v1/auth/status 的 version 用（F56）
ARG GIT_COMMIT_SHA=""
ENV GIT_COMMIT_SHA=$GIT_COMMIT_SHA

USER node
EXPOSE 3000
CMD ["node", "server/start.js"]
