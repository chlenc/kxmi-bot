FROM node:18-alpine

# Install pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /usr/src/app

# Install dependencies
COPY package.json pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile

# Copy Prisma schema
COPY prisma ./prisma

# Copy source files
COPY tsconfig.json ./
COPY src ./src
COPY public ./public

# Build (this will also generate Prisma Client)
RUN pnpm build

ENV NODE_ENV=production

# Expose port
EXPOSE 3000

# Run
CMD ["node", "dist/server.js"]
