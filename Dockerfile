FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && mkdir -p uploads && chown node:node uploads
USER node
EXPOSE 3000
# Migrations run through ts-node, so the dev dependencies stay in the image.
CMD ["sh", "-c", "npm run migration:run && exec node dist/main"]
