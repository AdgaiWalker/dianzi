FROM node:22-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.26.1 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/server/package.json ./packages/server/
COPY packages/frontlife-web/package.json ./packages/frontlife-web/
COPY packages/admin-console/package.json ./packages/admin-console/
COPY packages/dianzi-landing/package.json ./packages/dianzi-landing/

RUN pnpm install --frozen-lockfile --filter @dianzi/server...

COPY packages/shared/ ./packages/shared/
COPY packages/server/ ./packages/server/

WORKDIR /app/packages/server

EXPOSE 4000

CMD ["pnpm", "start"]
