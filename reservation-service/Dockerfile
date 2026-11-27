FROM node:22-alpine AS build
WORKDIR /app
COPY shared/auth ./shared/auth
WORKDIR /app/reservation-service
COPY reservation-service/package.json reservation-service/package-lock.json ./
RUN npm ci
COPY reservation-service/tsconfig.json ./
COPY reservation-service/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app/reservation-service
ENV NODE_ENV=production
COPY --from=build /app/shared/auth /app/shared/auth
COPY --from=build /app/reservation-service/node_modules ./node_modules
COPY --from=build /app/reservation-service/dist ./dist
USER node
EXPOSE 8070
CMD ["node", "dist/index.js"]
