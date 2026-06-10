FROM node:22-bookworm-slim

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY patches ./patches
COPY apps ./apps
COPY packages ./packages

# Dev VPS image: keep full workspace and tsx runtime for shared demo/debug loops.
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=development

EXPOSE 3001

CMD ["pnpm", "--filter", "@circle/api", "start"]
