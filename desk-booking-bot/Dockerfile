# Use the official Playwright image — includes all browser dependencies
FROM mcr.microsoft.com/playwright:v1.44.0-jammy

WORKDIR /app

COPY package.json ./
RUN npm install && npx playwright install chromium

COPY . .

# Create writable dirs
RUN mkdir -p logs screenshots

CMD ["node", "src/index.js"]
