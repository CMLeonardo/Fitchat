# ---------- FitChat: API + frontend em uma única imagem ----------
FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    PUBLIC_DIR=/app/public \
    TZ=America/Sao_Paulo

WORKDIR /app

# Dependências (camada cacheada)
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Código do backend
COPY backend/src ./src

# Frontend estático
COPY index.html style.css ./public/
COPY images ./public/images
COPY script ./public/script
COPY style ./public/style
COPY views ./public/views

USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/health || exit 1

CMD ["node", "src/server.js"]
