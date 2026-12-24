# ビルド環境
FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS builder

WORKDIR /app

COPY package.json pnpm-*.yaml ./
RUN npm install -g pnpm@12
RUN pnpm install --frozen-lockfile

ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ARG NEXT_PUBLIC_OPERATOR_NAME
ARG NEXT_PUBLIC_OPERATOR_ADDRESS
ARG NEXT_PUBLIC_OPERATOR_EMAIL
ARG NEXT_PUBLIC_OPERATOR_URL
ARG NEXT_PUBLIC_OPERATOR_NOTE
ENV NEXT_PUBLIC_OPERATOR_NAME=${NEXT_PUBLIC_OPERATOR_NAME}
ENV NEXT_PUBLIC_OPERATOR_ADDRESS=${NEXT_PUBLIC_OPERATOR_ADDRESS}
ENV NEXT_PUBLIC_OPERATOR_EMAIL=${NEXT_PUBLIC_OPERATOR_EMAIL}
ENV NEXT_PUBLIC_OPERATOR_URL=${NEXT_PUBLIC_OPERATOR_URL}
ENV NEXT_PUBLIC_OPERATOR_NOTE=${NEXT_PUBLIC_OPERATOR_NOTE}
ENV NODE_ENV=production
ENV NEXT_CACHE_DIR=/tmp/next-cache
ENV PORT=3000

COPY . .

RUN pnpm build

# 実行環境 (distroless: シェル・パッケージマネージャーなし)
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661 AS runner

WORKDIR /app

ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ENV NODE_ENV=production
ENV NEXT_CACHE_DIR=/tmp/next-cache
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=builder --chown=nonroot:nonroot /app/.next/standalone ./
COPY --from=builder --chown=nonroot:nonroot /app/.next/static ./.next/static
COPY --from=builder --chown=nonroot:nonroot /app/public ./public
COPY --from=builder --chown=nonroot:nonroot /app/drizzle ./drizzle

USER nonroot
EXPOSE ${PORT}

CMD ["server.js"]
