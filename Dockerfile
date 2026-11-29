# Study Companion – một container phục vụ cả frontend (Frontend/) và API (src/module) trên cùng một cổng.
# Biến cần đặt ở nền tảng: DATABASE_URL, SESSION_SECRET (≥ 32 ký tự). Khóa AI nằm trong Supabase Vault, không cần ở đây.
FROM node:24-slim
WORKDIR /app/src/module
COPY src/module/package*.json ./
RUN npm ci --omit=dev
COPY Frontend /app/Frontend
COPY src/module ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.js"]
