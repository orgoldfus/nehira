FROM oven/bun:1.5.0
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile
COPY index.html tsconfig.json ./
COPY public ./public
COPY src ./src
COPY server ./server
RUN bun run build
ENV PORT=8080
EXPOSE 8080
CMD ["bun", "server/railway.ts"]
