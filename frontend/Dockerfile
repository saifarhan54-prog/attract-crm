FROM node:24-slim
WORKDIR /srv
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]
