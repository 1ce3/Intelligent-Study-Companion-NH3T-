# Study Companion – multi-stage container: builds AeroStudy (React+Vite) and serves it with the Node API on one port.
# Required env vars on host (Render/Railway/Fly): DATABASE_URL, SESSION_SECRET (>= 32 chars). AI keys live in Supabase Vault.

FROM node:24-slim AS frontend-build
WORKDIR /build/aerostudy
COPY Frontend/aerostudy/package*.json ./
RUN npm ci
COPY Frontend/aerostudy ./
RUN npm run build

FROM node:24-slim
WORKDIR /app/src/module
COPY src/module/package*.json ./
RUN npm ci --omit=dev
COPY Frontend/AI_study_assistant /app/Frontend/AI_study_assistant
COPY Frontend/shared /app/Frontend/shared
COPY --from=frontend-build /build/aerostudy/dist /app/Frontend/aerostudy/dist
COPY src/module ./
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.js"]
