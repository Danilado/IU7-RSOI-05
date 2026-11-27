FROM node:22-alpine AS build
WORKDIR /app
COPY shared/auth ./shared/auth
WORKDIR /app/library-service
COPY library-service/package.json library-service/package-lock.json ./
RUN npm ci
COPY library-service/tsconfig.json ./
COPY library-service/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app/library-service
ENV NODE_ENV=production
COPY --from=build /app/shared/auth /app/shared/auth
COPY --from=build /app/library-service/node_modules ./node_modules
COPY --from=build /app/library-service/dist ./dist
USER node
EXPOSE 8060
CMD ["node", "dist/index.js"]
