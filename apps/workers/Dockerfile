FROM node:22-alpine

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/db/package.json packages/db/
COPY apps/workers/package.json apps/workers/

RUN pnpm install --frozen-lockfile

COPY packages/db packages/db/
COPY apps/workers apps/workers/

RUN cd packages/db && pnpm exec prisma generate

WORKDIR /app/apps/workers

EXPOSE 3001

CMD ["pnpm", "start"]
