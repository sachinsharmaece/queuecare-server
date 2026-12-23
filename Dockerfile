# One image for the API and the worker; compose chooses the entrypoint (CLAUDE.md).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts skips husky's prepare hook, which needs a git checkout.
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --from=build /app/dist ./dist
USER node
EXPOSE 4000
# node directly rather than `npm start`: npm does not forward SIGTERM, so graceful
# shutdown would never run.
CMD ["node", "dist/index.js"]
