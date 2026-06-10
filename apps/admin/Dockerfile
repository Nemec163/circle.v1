FROM node:22-bookworm-slim

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY patches ./patches
COPY apps ./apps
COPY packages ./packages

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @circle/admin build

ENV NODE_ENV=production

EXPOSE 3000

CMD ["pnpm", "--filter", "@circle/admin", "exec", "next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
