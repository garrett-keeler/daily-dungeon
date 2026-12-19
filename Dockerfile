FROM node:22-bookworm-slim

# dungeon.sh is a bash script, so the runtime image must include bash.
RUN apt-get update \
  && apt-get install -y --no-install-recommends bash \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY dungeon.sh server.js ./
COPY src ./src
COPY public ./public

RUN chmod +x dungeon.sh

ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
