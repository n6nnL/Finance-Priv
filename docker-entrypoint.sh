#!/bin/sh
# ============================================================
#  docker-entrypoint.sh — Railway container-ийн entrypoint
#
#  ЗОРИЛГО: нууц утгыг image-д хийхгүйгээр runtime-д тавих, БА AWS-ээс
#  Railway руу шилжих хооронд container-ийг "maintenance" төлөвт барих.
#
#  ХОЁР ТӨЛӨВ:
#   1. APP_ENV_BUNDLE_B64 ТАВИАГҮЙ → maintenance: процесс ОГТ эхлэхгүй,
#      `sleep infinity`. Ингэснээр Railway crash-loop хийхгүй, БА AWS дээрх
#      listener/bot-уудтай зэрэгцэж ажиллахгүй.
#      ⚠️ ЯАГААД ЗААВАЛ: Telegram getUpdates нь нэг token-д ЗӨВХӨН нэг
#      polling зөвшөөрдөг (409 Conflict), Discord мэдэгдэл давхардана,
#      Gmail-ийг хоёр listener зэрэг уншина. Тиймээс cutover хийх хүртэл
#      Railway бундлыг ОГТ авч болохгүй.
#   2. APP_ENV_BUNDLE_B64 ТАВИГДСАН → бундлыг задалж /app-д тавиад
#      pm2-runtime-ээр 4 процессыг эхлүүлнэ.
#
#  БУНДЛЫН ФОРМАТ: repo-той ижил харьцангуй замтай файлуудын tar.gz,
#  base64 болгосон (`scripts/railway-env-bundle.mjs` үүсгэнэ):
#      .env            → /app/.env
#      api/.env        → /app/api/.env
#
#  ⚠️ НУУЦЛАЛ: бундлын агуулгыг ХЭЗЭЭ Ч echo/лог хийхгүй. Зөвхөн задарсан
#  файлын НЭР-ийг бичнэ. Задарсан нууц файлууд chmod 600.
#
#  ⚠️ /data нь Railway volume. DB-ийн зам бүгд бундлын .env дотор
#  /data/... гэж бичигдсэн байх ёстой (railway-env-bundle.mjs хийнэ).
# ============================================================
set -eu

if [ -z "${APP_ENV_BUNDLE_B64:-}" ]; then
  echo "🛠 maintenance mode: APP_ENV_BUNDLE_B64 байхгүй"
  echo "   → процесс эхлэхгүй. Cutover-ийн үед Railway variable-ээр бундлыг тавина."
  exec sleep infinity
fi

BUNDLE_DIR="$(mktemp -d)"
trap 'rm -rf "$BUNDLE_DIR"' EXIT INT TERM

# base64 → tar.gz → /app. Агуулга ХЭЗЭЭ Ч stdout-д гарахгүй.
printf '%s' "$APP_ENV_BUNDLE_B64" | base64 -d > "$BUNDLE_DIR/bundle.tar.gz" 2>/dev/null || {
  echo "❌ APP_ENV_BUNDLE_B64 base64 задрахгүй байна (утга хэвлэгдэхгүй)" >&2
  exit 1
}

tar -xzf "$BUNDLE_DIR/bundle.tar.gz" -C /app || {
  echo "❌ Бундлын tar.gz задрахгүй байна" >&2
  exit 1
}

echo "📦 env бундл задарлаа. Файлууд:"
tar -tzf "$BUNDLE_DIR/bundle.tar.gz" | sed 's/^/   · /'

# Нууц файлууд зөвхөн эзэнд уншигдахаар
for f in $(tar -tzf "$BUNDLE_DIR/bundle.tar.gz"); do
  case "$f" in
    */ ) continue ;;  # лавлах
  esac
  [ -f "/app/$f" ] && chmod 600 "/app/$f" || true
done

rm -rf "$BUNDLE_DIR"
trap - EXIT INT TERM

# /data (Railway volume) байх ёстой — DB хоёул тэнд
mkdir -p /data /app/logs

echo "🚀 pm2-runtime start ecosystem.config.cjs (4 процесс)"
exec pm2-runtime start ecosystem.config.cjs
