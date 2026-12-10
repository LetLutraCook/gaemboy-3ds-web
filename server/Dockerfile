# From the repository root, after a build:  docker build -f server/Dockerfile -t gaemboy3ds .
FROM node:24-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev
COPY server/server.mjs ./server/
COPY azahar-web/dist ./site
ENV HOST=0.0.0.0 PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server/server.mjs", "site"]
