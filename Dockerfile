# ============================================================
#  Dockerfile — Railway нэг service дотор 4 процесс (pm2-runtime)
#
#  ЗОРИЛГО: AWS EC2-оос Railway руу шилжсэний дараа listener + api +
#  discord + telegram ДӨРВҮҮЛЭЭ НЭГ container дотор pm2-runtime-ээр
#  ажиллана (ecosystem.config.cjs-ийн 4 app). SQLite 2 файл нь Railway
#  volume (/data) дээр — container дахин байгуулагдахад ч өгөгдөл үлдэнэ.
#
#  ⚠️ GOTCHA-ууд:
#   1. Node 24 ЗААВАЛ — `node:sqlite` (DatabaseSync) built-in нь 22.5+-д л
#      байдаг. better-sqlite3 руу БУУХГҮЙ (native build шаарддаг).
#   2. TZ=Asia/Ulaanbaatar ЗААВАЛ — `budgetCycle.js` серверийн локал цагийн
#      бүсэд найддаг (§14). tzdata сууж байх ёстой, эс бөгөөс TZ үл хэрэгсэнэ.
#   3. dashboard/dist-г build stage-д л үүсгэнэ. `dashboard/src` нь
#      `../../../config/*.js`-ээс импортолдог тул build stage-д `config/`-ийг
#      ЗААВАЛ хамт хуулна (эс бөгөөс vite resolve алдана).
#   4. npm ci нь 4 runtime пакеж (root/api/discord/telegram) ТУС ТУСДАА —
#      workspace БИШ, тус бүр өөрийн package-lock.json-той.
#   5. Нууц утга image-д ОРОХГҮЙ. Runtime-д `APP_ENV_BUNDLE_B64`-ээс
#      docker-entrypoint.sh задалж тавина (.dockerignore нь .env*-ийг хасдаг).
#   6. sqlite3 CLI нь `railway ssh` дээр integrity_check / row count шалгахад.
# ============================================================

# ---------- 1) BUILD STAGE: dashboard (Vite + React + Tailwind) ----------
FROM node:24-bookworm-slim AS dashboard-build
WORKDIR /app

# Lock-ийн давхарга тусад нь — зөвхөн dependency өөрчлөгдөхөд дахин суулгана
COPY dashboard/package.json dashboard/package-lock.json ./dashboard/
RUN cd dashboard && npm ci

# config/ нь ЗААВАЛ (gotcha 3) — dashboard/src түүнээс импортолдог
COPY config/ ./config/
COPY dashboard/ ./dashboard/
RUN cd dashboard && npm run build

# ---------- 2) RUNTIME STAGE ----------
FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production \
    TZ=Asia/Ulaanbaatar

# tzdata — TZ хувьсагч ажиллахын тулд (gotcha 2); sqlite3 — ops шалгалтад;
# ca-certificates — Google/Telegram/Discord HTTPS-д.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tzdata sqlite3 ca-certificates \
 && ln -snf /usr/share/zoneinfo/$TZ /etc/localtime \
 && echo "$TZ" > /etc/timezone \
 && rm -rf /var/lib/apt/lists/*

# pm2 — global (pm2-runtime нь container-ийн PID 1 болно)
RUN npm install -g pm2@5.4.3

WORKDIR /app

# --- Production dependency-ууд: 4 пакеж тус тусдаа (gotcha 4) ---
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY api/package.json api/package-lock.json ./api/
RUN cd api && npm ci --omit=dev

COPY discord/package.json discord/package-lock.json ./discord/
RUN cd discord && npm ci --omit=dev

COPY telegram/package.json telegram/package-lock.json ./telegram/
RUN cd telegram && npm ci --omit=dev

# --- Эх код (.dockerignore нь node_modules/dist/.env*/data-г хасдаг) ---
COPY . .

# --- Build хийгдсэн dashboard (api/app.js түүнийг static serve хийнэ) ---
COPY --from=dashboard-build /app/dashboard/dist ./dashboard/dist

# pm2-ийн лог файлын зам (ecosystem.config.cjs-д /app/logs/*.log)
RUN mkdir -p /app/logs /data && chmod +x /app/docker-entrypoint.sh

# API-ийн порт. ⚠️ Railway-д PORT=3000 гэж ТОГТООНО — listener-ийн
# WEBSITE_API_URL нь localhost:3000-д хатуу найддаг (бундл дотор).
EXPOSE 3000

ENTRYPOINT ["/app/docker-entrypoint.sh"]
