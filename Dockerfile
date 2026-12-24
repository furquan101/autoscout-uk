FROM node:22-bookworm-slim

ENV TZ=Europe/London \
    CHROME_PATH=/usr/bin/chromium \
    PUPPETEER_SKIP_DOWNLOAD=true \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_AUDIT=false

WORKDIR /opt/render/project/src

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    fonts-liberation \
    g++ \
    make \
    python3 \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json .npmrc ./
COPY backend/package.json backend/package.json

RUN npm ci --include=dev
RUN npm install --prefix backend

COPY . .

EXPOSE 10000

CMD ["node", "backend/server.js"]
