FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY lib ./lib
COPY worker ./worker
COPY tsconfig.json ./
ENV NODE_ENV=production
USER node
CMD ["node", "--import", "tsx", "worker/index.ts"]
