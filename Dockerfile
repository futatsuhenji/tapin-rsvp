# ビルド環境
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS builder

WORKDIR /app

COPY package.json pnpm-*.yaml ./
RUN npm install -g pnpm@12
RUN pnpm install --frozen-lockfile

ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ENV NODE_ENV=production
ENV NEXT_CACHE_DIR=/tmp/next-cache
ENV PORT=3000

COPY . .

RUN pnpm build

# 実行環境
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS runner

WORKDIR /app

ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ENV NODE_ENV=production
ENV NEXT_CACHE_DIR=/tmp/next-cache
ENV PORT=3000

COPY --from=builder /app/package.json /app/pnpm-*.yaml ./
RUN npm install -g pnpm@12
RUN pnpm install --prod --frozen-lockfile
RUN mkdir -p ${NEXT_CACHE_DIR} && chown -R node:node ${NEXT_CACHE_DIR}

COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./prisma.config.ts

USER node
EXPOSE ${PORT}

CMD ["pnpm", "start"]
