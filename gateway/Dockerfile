FROM node:22-alpine AS build
WORKDIR /app
COPY shared/auth ./shared/auth
WORKDIR /app/gateway
COPY gateway/package.json gateway/package-lock.json ./
RUN npm ci
COPY gateway/tsconfig.json ./
COPY gateway/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app/gateway
ENV NODE_ENV=production
COPY --from=build /app/shared/auth /app/shared/auth
COPY --from=build /app/gateway/node_modules ./node_modules
COPY --from=build /app/gateway/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
