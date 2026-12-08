# Dev image shared by the deps, api and web services.
# Source is bind-mounted at /app; nothing is copied in.
FROM node:24.23.0-alpine

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@12.26.0 --activate

WORKDIR /app
