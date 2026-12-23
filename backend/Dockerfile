# syntax=docker/dockerfile:1
ARG NODE_VERSION=26.15.1
ARG PNPM_VERSION=12.30.1

FROM node:${NODE_VERSION}-alpine AS builder
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter backend... --store-dir /pnpm/store

COPY backend/tsconfig.json ./backend/
COPY backend/src ./backend/src
COPY backend/seeds ./backend/seeds

RUN pnpm --filter backend build

FROM node:${NODE_VERSION}-alpine AS runner
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
WORKDIR /app

ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --filter backend... --store-dir /pnpm/store

COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/seeds ./backend/seeds

RUN chown -R node:node /app
USER node

WORKDIR /app/backend
EXPOSE 5000

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:5000/healthz').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server.js"]
