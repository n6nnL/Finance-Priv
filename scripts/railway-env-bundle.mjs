#!/usr/bin/env node
// ============================================================
//  scripts/railway-env-bundle.mjs — Railway-ийн env бундл үүсгэгч
//
//  ЗОРИЛГО: AWS-ээс хуулж авсан .env файлуудыг (нууц утгыг ХЭЗЭЭ Ч
//  хэвлэхгүйгээр) Railway-д тохирох зам/домейнтэй болгож засаад НЭГ
//  tar.gz + base64 болгож гаргана. Тэр base64-ийг Railway-ийн
//  `APP_ENV_BUNDLE_B64` хувьсагчид тавина → docker-entrypoint.sh задална.
//
//  ЯАГААД БУНДЛААР: Railway-д 50+ нууц хувьсагчийг гараар тавих нь
//  алдаатай бөгөөд `config/loadEnv.js`-ийн ЗАГВАРЫГ эвдэнэ — root .env
//  болон api/.env-д ИЖИЛ НЭРТЭЙ (`DB_PATH`) ӨӨР утга байдаг (§11).
//  Service-ийн түвшинд тавьсан хувьсагч нь систем env болж ХОЁУЛАНГ
//  НЬ дардаг (loadEnv нь зөвхөн undefined түлхүүрт бичдэг) → listener
//  API-ийн DB-г өөрийн DB гэж уншина. Тиймээс нууц утга ФАЙЛААР л явна.
//
//  ⚠️ ГОТЧА-УУД:
//   1. Нууц утга stdout-д ОГТ гарахгүй — зөвхөн ӨӨРЧИЛСӨН ТҮЛХҮҮРИЙН НЭР.
//   2. Гаралт repo дотор БИЧИГДЭХГҮЙ (assert-ээр хамгаалсан).
//   3. root `.env`-ийн `OAUTH_REDIRECT_URI` нь Desktop-type OAuth client-ийн
//      loopback (http://localhost:53682/...) — ҮҮНИЙГ ХЭЗЭЭ Ч https домейн
//      болгож болохгүй (§7.2: desktop client custom https redirect ОГТ
//      дэмждэггүй → redirect_uri_mismatch). Тиймээс URL түлхүүрийг зөвхөн
//      хуучин домейн (duckdns) агуулж байвал л сольдог.
//   4. `WEBSITE_API_URL` нь container ДОТОРХ localhost:3000 хэвээр үлдэнэ
//      (listener → API нэг container дотор).
//   5. `DASHBOARD_BASE_URL` хоосон бол ХООСОН хэвээр — api/routes/auth.js
//      хоосон үед харьцангуй '/' redirect хийдэг (домейноос хараат биш).
//   6. tar.gz-г гаднын пакежгүйгээр бичнэ (доорх ustar writer) — `tar`
//      команд Windows дээр замыг эвддэг тул ашиглаагүй.
//
//  Ажиллуулах:
//    node scripts/railway-env-bundle.mjs \
//      --src  "D:/golomt-migration-backup/20261203-1200/aws" \
//      --out  "D:/golomt-migration-backup/20261203-1200" \
//      --domain yourfinance.up.railway.app
//
//  Нэмэлт: --old-domain <host>  (default: golomt-fin.duckdns.org)
// ============================================================

import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- CLI ----------
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[(i += 1)] : 'true';
    out[key] = val;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const SRC = args.src ? resolve(args.src) : null;
const OUT = args.out ? resolve(args.out) : null;
const DOMAIN = (args.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
const OLD_DOMAIN = (args['old-domain'] || 'golomt-fin.duckdns.org').trim();

if (!SRC || !OUT || !DOMAIN) {
  console.error('Хэрэглээ: node scripts/railway-env-bundle.mjs --src <folder> --out <folder> --domain <host> [--old-domain <host>]');
  process.exit(2);
}
if (!existsSync(SRC) || !statSync(SRC).isDirectory()) {
  console.error(`❌ --src лавлах байхгүй: ${SRC}`);
  process.exit(2);
}
// ГОТЧА 2 — гаралт repo дотор бичигдэхгүй
const outNorm = OUT.endsWith(sep) ? OUT : OUT + sep;
const repoNorm = REPO_ROOT.endsWith(sep) ? REPO_ROOT : REPO_ROOT + sep;
if (outNorm.toLowerCase().startsWith(repoNorm.toLowerCase())) {
  console.error(`❌ --out нь repo дотор байж БОЛОХГҮЙ (нууц утга git-д орох эрсдэл): ${OUT}`);
  process.exit(2);
}

const NEW_ORIGIN = `https://${DOMAIN}`;

// ---------- Бундлын бүрэлдэхүүн (A1 инвентаризацаас) ----------
// repoRel нь container дотор /app/<repoRel> болж задарна.
const MEMBERS = [
  { repoRel: '.env', required: true },
  { repoRel: 'api/.env', required: true },
];

// ---------- Засагдах түлхүүрүүд ----------
// ҮРГЭЛЖ тавигдана (байхгүй бол НЭМЭГДЭНЭ) — DB ба bot state нь /data volume дээр.
const FORCED = {
  '.env': {
    DB_PATH: '/data/listener.sqlite',            // listener-ийн өөрийн state DB
    API_DB_PATH: '/data/transactions.sqlite',    // listener → API-ийн DB (google_tokens)
    DISCORD_DB_PATH: '/data/transactions.sqlite',// discord/config.js polling
    TELEGRAM_DB_PATH: '/data/transactions.sqlite',
    DISCORD_STATE_PATH: '/data/discord-state.json',
    TELEGRAM_STATE_PATH: '/data/telegram-state.json',
    DASHBOARD_PUBLIC_URL: NEW_ORIGIN,            // telegram onboarding холбоос
  },
  'api/.env': {
    DB_PATH: '/data/transactions.sqlite',
  },
};

// Домейн агуулж байвал л солигдох URL түлхүүрүүд (ГОТЧА 3/4/5).
const URL_KEYS = new Set([
  'OAUTH_REDIRECT_URI',
  'LOGIN_OAUTH_REDIRECT_URI',
  'GOOGLE_OAUTH_REDIRECT_URI', // ⚠️ код УНШДАГГҮЙ (legacy), гэхдээ тогтвортой байхын тулд засна
  'GMAIL_OAUTH_REDIRECT_URI',
  'DASHBOARD_PUBLIC_URL',
  'DASHBOARD_BASE_URL',
  'WEBSITE_API_URL',
  'DISCORD_API_BASE',
  'TELEGRAM_API_BASE',
]);

// ---------- .env мөр-мөрөөр засах (коммент/дараалал хадгална) ----------
function rewriteEnv(text, memberRel) {
  const forced = FORCED[memberRel] || {};
  const seen = new Set();
  const changed = new Set();
  const lines = text.split(/\r?\n/);

  const out = lines.map((line) => {
    const m = /^(\s*)([A-Za-z_][A-Za-z_0-9]*)(\s*=)(.*)$/.exec(line);
    if (!m) return line; // коммент / хоосон мөр
    const [, pad, key, eq, rawVal] = m;
    seen.add(key);
    let val = rawVal;

    if (Object.prototype.hasOwnProperty.call(forced, key)) {
      if (val.trim() !== forced[key]) changed.add(key);
      return `${pad}${key}${eq}${forced[key]}`;
    }

    // Хуучин домейн агуулсан URL → шинэ origin (http ч https болно)
    if (URL_KEYS.has(key) && val.includes(OLD_DOMAIN)) {
      const next = val
        .replace(new RegExp(`https?://${OLD_DOMAIN.replace(/\./g, '\\.')}`, 'g'), NEW_ORIGIN)
        .replace(new RegExp(OLD_DOMAIN.replace(/\./g, '\\.'), 'g'), DOMAIN);
      if (next !== val) changed.add(key);
      val = next;
      return `${pad}${key}${eq}${val}`;
    }

    // Домейнгүй ч хаа нэгтээ хуучин домейн байвал (URL_KEYS-д биш) — зөвхөн СЭРЭМЖЛҮҮЛНЭ
    if (!URL_KEYS.has(key) && val.includes(OLD_DOMAIN)) {
      console.warn(`⚠️  ${memberRel}: ${key} нь хуучин домейн агуулж байна ч URL_KEYS-д БАЙХГҮЙ — ЗАСАГДААГҮЙ`);
    }
    return line;
  });

  // Байхгүй FORCED түлхүүрүүдийг нэмнэ
  const missing = Object.keys(forced).filter((k) => !seen.has(k));
  if (missing.length) {
    out.push('');
    out.push('# --- Railway migration (scripts/railway-env-bundle.mjs нэмсэн) ---');
    for (const k of missing) {
      out.push(`${k}=${forced[k]}`);
      changed.add(k);
    }
  }

  return { text: out.join('\n'), changed: [...changed].sort() };
}

// ---------- Хамгийн бага ustar tar writer (гаднын пакежгүй, ГОТЧА 6) ----------
function tarHeader(name, size, mode = 0o600, mtime = Math.floor(Date.now() / 1000)) {
  const h = Buffer.alloc(512, 0);
  const put = (str, off, len) => h.write(str.slice(0, len), off, len, 'utf8');
  const oct = (num, off, len) => put(num.toString(8).padStart(len - 1, '0') + '\0', off, len);

  if (Buffer.byteLength(name) > 100) throw new Error(`tar: нэр хэтэрхий урт: ${name}`);
  put(name, 0, 100);
  oct(mode & 0o7777, 100, 8);
  oct(0, 108, 8);   // uid
  oct(0, 116, 8);   // gid
  oct(size, 124, 12);
  oct(mtime, 136, 12);
  put('        ', 148, 8); // chksum — эхлээд зай
  put('0', 156, 1);        // typeflag: ердийн файл
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  put('root', 265, 32);
  put('root', 297, 32);

  let sum = 0;
  for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return h;
}

function makeTar(entries) {
  const parts = [];
  for (const e of entries) {
    const data = Buffer.from(e.content, 'utf8');
    parts.push(tarHeader(e.name, data.length, e.mode));
    parts.push(data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) parts.push(Buffer.alloc(pad, 0));
  }
  parts.push(Buffer.alloc(1024, 0)); // хоёр хоосон блок = файлын төгсгөл
  return Buffer.concat(parts);
}

// ---------- Үндсэн урсгал ----------
const entries = [];
const report = [];

for (const m of MEMBERS) {
  const srcPath = join(SRC, m.repoRel);
  if (!existsSync(srcPath)) {
    if (m.required) {
      console.error(`❌ Бундлын ЗААВАЛ файл --src дотор байхгүй: ${m.repoRel}`);
      process.exit(1);
    }
    console.warn(`⚠️  алгассан (байхгүй): ${m.repoRel}`);
    continue;
  }
  const raw = readFileSync(srcPath, 'utf8');
  const { text, changed } = rewriteEnv(raw, m.repoRel);
  entries.push({ name: m.repoRel, content: text.endsWith('\n') ? text : text + '\n', mode: 0o600 });
  report.push({ file: m.repoRel, changed });
}

const tar = makeTar(entries);
const gz = gzipSync(tar, { level: 9 });
const b64 = gz.toString('base64');

mkdirSync(OUT, { recursive: true });
const gzPath = join(OUT, 'app-env-bundle.tar.gz');
const b64Path = join(OUT, 'app-env-bundle.tar.gz.b64');
writeFileSync(gzPath, gz, { mode: 0o600 });
writeFileSync(b64Path, b64, { mode: 0o600 });

// ---------- Тайлан: ЗӨВХӨН НЭР (ГОТЧА 1) ----------
console.log('📦 Бундл үүслээ (нууц утга ХЭВЛЭГДЭЭГҮЙ)');
console.log(`   tar.gz : ${gzPath}`);
console.log(`   base64 : ${b64Path}`);
console.log(`   Шинэ домейн : ${NEW_ORIGIN}   (хуучин: ${OLD_DOMAIN})`);
console.log(`   Хэмжээ      : tar=${tar.length}B  gz=${gz.length}B  b64=${b64.length} тэмдэгт`);
console.log('   Агуулга     : ' + entries.map((e) => e.name).join(', '));
for (const r of report) {
  console.log(`   ✏️  ${r.file} — өөрчилсөн түлхүүр (${r.changed.length}): ${r.changed.join(', ') || '(байхгүй)'}`);
}
console.log('\n   Railway-д тавих:  railway variables --set "APP_ENV_BUNDLE_B64=$(cat <b64 файл>)"');
