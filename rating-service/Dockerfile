FROM node:22-alpine AS build
WORKDIR /app
COPY shared/auth ./shared/auth
WORKDIR /app/rating-service
COPY rating-service/package.json rating-service/package-lock.json ./
RUN npm ci
COPY rating-service/tsconfig.json ./
COPY rating-service/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app/rating-service
ENV NODE_ENV=production
COPY --from=build /app/shared/auth /app/shared/auth
COPY --from=build /app/rating-service/node_modules ./node_modules
COPY --from=build /app/rating-service/dist ./dist
USER node
EXPOSE 8050
CMD ["node", "dist/index.js"]
