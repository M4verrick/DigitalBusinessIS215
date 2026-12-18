FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY test ./test
USER node
EXPOSE 8092
CMD ["node", "src/index.ts"]
