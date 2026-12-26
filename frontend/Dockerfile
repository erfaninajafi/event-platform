FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci
COPY . .
RUN chmod -R a+rX /app/app /app/public
RUN npm run build && chown -R node:node .next
USER node
CMD ["npm","start"]
