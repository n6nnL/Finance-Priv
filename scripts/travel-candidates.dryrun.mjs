#!/usr/bin/env node
// ============================================================
//  scripts/travel-candidates.dryrun.mjs — «Аялал жуулчлал» ангиллын
//  НЭРЭЭ ДЭВШҮҮЛЭХ гүйлгээг тоолох ЗӨВХӨН УНШИХ тайлан (Phase 0 диагностик)
//
//  ЯАГААД ЭНЭ СКРИПТ: шинэ дээд түвшний ангилал нэмэхээс ӨМНӨ «тэр ангилалд
//  унах гүйлгээ ямар байна, одоо аль ангилалд хэвтэж байна, хэд нь аль хэдийн
//  ГАРААР засагдсан (`manually_edited=1`), хэд нь сурсан override-оор хучигдсан»
//  гэдгийг мэдэх хэрэгтэй. Үүнийг мэдэхгүйгээр keyword нэмэх/устгах нь
//  хэрэглэгчийн шийдвэрийг сохроор дарах эрсдэлтэй.
//
//  ★★★ ИНВАРИАНТ: ЭНЭ СКРИПТ DB-Д ЮУ Ч БИЧИХГҮЙ. ★★★
//    • DB нь `readOnly: true`-ээр нээгдэнэ (SQLite ӨӨРӨӨ бичилтийг хориглоно).
//    • readOnly горим БОЛОМЖГҮЙ бол скрипт АЖИЛЛАХААС ТАТГАЛЗАНА (exit 1).
//      ⚠️ Энэ нь `scripts/backfill-overrides.js`-ээс ЗОРИУД ЯЛГААТАЙ: тэр нь
//      readOnly унавал бичих эрхээр нээдэг (WAL сэргээлт). Энд тийм fallback
//      БАЙХГҮЙ — диагностик скрипт production DB-д ямар ч шалтгаанаар бичих
//      эрхтэй нээгдэх ЁСГҮЙ.
//    • `INSERT`/`UPDATE`/`DELETE`/`BEGIN` энэ файлд нэг ч БАЙХГҮЙ.
//    • Тэг бичилтийг `test/travelDryrun.test.js` fixture DB дээр нотолно.
//
//  ТААРУУЛАЛТЫН ХҮРЭЭ (зөвхөн ЭНЭ скрипт дотор — `config/`-д ОРОХГҮЙ):
//    Доорх `PATTERNS` нь ангиллын ДҮРЭМ БИШ, зөвхөн тайлангийн шүүлтүүр.
//    «Аялал жуулчлал» ангилалд keyword дүрэм ХЭЗЭЭ Ч БИЧИГДЭХГҮЙ (§8-ийн
//    STOREBOM сургамж: Голомт мерчантын нэрийг 16 тэмдэгтэд таслана), тиймээс
//    эдгээр хэв маягийг `config/categories.js` рүү зөөх нь ХОРИГЛОНО.
//
//  ⚠️ ӨРГӨН ТОКЕНЫ УРХИ (бодит өгөгдлөөс батлагдсан): `air` гэсэн 3 үсэг нь
//     `EB -HAIRTAI SHUU`, `0930 ZAIRMBOM` (зайрмаг!) мэт мерчантад таарна;
//     `АВТО` нь `АВТО ЗАСВАР` (машины засвар = «Тээвэр») -д таарна. Тиймээс
//     хэв маяг нь ЗААВАЛ тодорхой байх ёстой (`AIRPORT`, `AIRBNB`, `АВТОВОКЗАЛ`),
//     бүдэг нь `weak: true`-ээр тэмдэглэгдэж тайланд тусад нь харагдана.
//
//  Ашиглалт:
//    API_DB_PATH=./api/data/transactions.sqlite \
//      node scripts/travel-candidates.dryrun.mjs --user 1
//
//    DB зам нь ЗӨВХӨН env-ээс (`API_DB_PATH` эсвэл `DB_PATH`) — кодод хатуу
//    бичигдэх зам БАЙХГҮЙ. `--user <id>` нь ЗААВАЛ (per-user тусгаарлалт, §13.1).
//
//  Гаралт:
//    (a) консол дүгнэлт — одоогийн ангиллаар ба таарсан хэв маягаар бүлэглэсэн;
//    (b) `data/travel-candidates.<userId>.csv` (data/ нь gitignored) —
//        `id, txn_date, current_category, matched_pattern, manually_edited,
//         has_override, description`. ⚠️ ДҮН (amount) БАГАНА БАЙХГҮЙ (§16).
//    (c) нэр дэвшигчийн хэв маягт таарах одоо байгаа `category_overrides`
//        мөрүүд (зөвхөн pattern + одоогийн ангилал).
// ============================================================

import { DatabaseSync } from 'node:sqlite';
import { resolve, isAbsolute, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

import { normalizeMerchant } from '../api/db.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// ------------------------------------------------------------
//  Нэр дэвшигчийн хэв маяг — ЗӨВХӨН ТАЙЛАНГИЙН ШҮҮЛТҮҮР
// ------------------------------------------------------------
//  `group`  — тайланд бүлэглэх шошго
//  `p`      — том/жижиг үсэг үл хамааран хайгдах дэд мөр (substring)
//  `weak`   — бүдэг (хуурамч таарал гарч магадгүй) → тайланд тусад нь
//
//  ХҮРЭЭНИЙ ЗААГ (ангиллын хүрээ ийм байна гэдгийг энд БАРИМТЖУУЛАВ):
//    хот хоорондын/гадаад аялал (онгоц, галт тэрэг, хот хоорондын автобус),
//    хоноглолт, тур, виз, аялал захиалгын платформ → «Аялал жуулчлал».
//    Хот ДОТРЫН такси, шатахуун, авто засвар, хотын автобус → «Тээвэр» ХЭВЭЭР.
const PATTERNS = [
  // --- Агаарын тээвэр / онгоцны буудал ---
  { group: 'агаарын тээвэр', p: 'MIAT' },
  { group: 'агаарын тээвэр', p: 'HUNNU' },
  { group: 'агаарын тээвэр', p: 'AERO MONGOLIA' },
  { group: 'агаарын тээвэр', p: 'AEROMONGOLIA' },
  { group: 'агаарын тээвэр', p: 'AIRLINE' },
  { group: 'агаарын тээвэр', p: 'AIRWAYS' },
  { group: 'агаарын тээвэр', p: 'KOREAN AIR' },
  { group: 'агаарын тээвэр', p: 'AIR CHINA' },
  { group: 'агаарын тээвэр', p: 'TURKISH AIR' },
  { group: 'онгоцны буудал', p: 'AIRPORT' },
  { group: 'онгоцны буудал', p: 'CHINGGIS KHAAN INT' },
  { group: 'онгоцны буудал', p: 'НИСЭХ БУУДАЛ' },
  { group: 'онгоцны буудал', p: 'НИСЛЭГ' },

  // --- Захиалгын платформ ---
  { group: 'захиалгын платформ', p: 'AGODA' },
  { group: 'захиалгын платформ', p: 'BOOKING.COM' },
  { group: 'захиалгын платформ', p: 'BOOKING' },
  { group: 'захиалгын платформ', p: 'AIRBNB' },
  { group: 'захиалгын платформ', p: 'TRIP.COM' },
  { group: 'захиалгын платформ', p: 'EXPEDIA' },
  { group: 'захиалгын платформ', p: 'HOTELS.COM' },
  { group: 'захиалгын платформ', p: 'KLOOK' },
  { group: 'захиалгын платформ', p: 'SKYSCANNER' },

  // --- Хоноглолт ---
  { group: 'хоноглолт', p: 'HOTEL' },
  { group: 'хоноглолт', p: 'HOSTEL' },
  { group: 'хоноглолт', p: 'ZOCHID BUUDAL' },
  { group: 'хоноглолт', p: 'ЗОЧИД БУУДАЛ' },
  { group: 'хоноглолт', p: 'RESORT' },
  { group: 'хоноглолт', p: 'GUEST HOUSE' },
  { group: 'хоноглолт', p: 'GUESTHOUSE' },

  // --- Галт тэрэг / хот хоорондын ---
  { group: 'галт тэрэг/хот хооронд', p: 'УБТЗ' },
  { group: 'галт тэрэг/хот хооронд', p: 'UBTZ' },
  { group: 'галт тэрэг/хот хооронд', p: 'RAILWAY' },
  { group: 'галт тэрэг/хот хооронд', p: 'ТӨМӨР ЗАМ' },
  { group: 'галт тэрэг/хот хооронд', p: 'TOMOR ZAM' },
  { group: 'галт тэрэг/хот хооронд', p: 'АВТОВОКЗАЛ' },
  { group: 'галт тэрэг/хот хооронд', p: 'AVTOVOKZAL' },
  { group: 'галт тэрэг/хот хооронд', p: 'ДРАГОН ТӨВ' },
  { group: 'галт тэрэг/хот хооронд', p: 'DRAGON TOV' },

  // --- Тур / виз / аялал ---
  { group: 'тур/виз/аялал', p: 'АЯЛАЛ' },
  { group: 'тур/виз/аялал', p: 'ЖУУЛЧЛАЛ' },
  { group: 'тур/виз/аялал', p: 'TRAVEL' },
  { group: 'тур/виз/аялал', p: 'VISA CENTER' },
  { group: 'тур/виз/аялал', p: 'TOUR', weak: true },  // 'TOURNAMENT' мэтэд таарч магадгүй

  // --- Phase 0-ийн БОДИТ description grep-ээс НЭМЭГДСЭН (бүдэг) ---
  //  Локал snapshot-д `TICKET-…` ба `BS TICKET` гэсэн 2 өөр мерчант олдсон.
  //  Билет нь АЯЛАЛЫН ч, ТОГЛОЛТЫН ч байж болно → weak, гараар шийдэгдэнэ.
  { group: 'билет (бүдэг)', p: 'TICKET', weak: true },
  { group: 'билет (бүдэг)', p: 'БИЛЕТ', weak: true },
];

// ------------------------------------------------------------
//  CLI
// ------------------------------------------------------------
function parseArgs(argv) {
  const out = { user: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--user') out.user = argv[++i];
    else if (a.startsWith('--user=')) out.user = a.slice(7);
    else if (a === '--out') out.out = argv[++i];
    else if (a.startsWith('--out=')) out.out = a.slice(6);
    else if (a === '--help' || a === '-h') out.help = true;
    else { console.error(`Танихгүй аргумент: ${a}`); process.exit(2); }
  }
  return out;
}

function usage() {
  console.log(`
scripts/travel-candidates.dryrun.mjs — «Аялал жуулчлал»-ын нэр дэвшигчийн
ЗӨВХӨН УНШИХ тайлан. DB-д юу ч бичихгүй.

  --user <id>   ЗААВАЛ. Бүх query ЗӨВХӨН тэр хэрэглэгчээр scope-логдоно.
  --out <зам>   CSV-ийн зам (default: data/travel-candidates.<userId>.csv)
  -h, --help    Энэ тусламж

DB зам нь env-ээс: API_DB_PATH (cwd-д харьцангуй) эсвэл DB_PATH (api/-д
харьцангуй). Хоёулаа байхгүй бол скрипт ТАТГАЛЗАНА — кодод зам хатуу
бичигдээгүй (§13.5, §16).
`);
}

/**
 * DB зам ЗӨВХӨН env-ээс. Хатуу бичигдсэн default БАЙХГҮЙ — хэрэглэгч аль DB-г
 * уншиж байгаагаа ТОДОРХОЙ зааж өгөх ёстой (production-ыг санамсаргүй нээхгүй).
 * @returns {string|null}
 */
function resolveDbPathFromEnv() {
  if (process.env.API_DB_PATH) {
    const p = process.env.API_DB_PATH;
    return isAbsolute(p) ? p : resolve(process.cwd(), p);
  }
  if (process.env.DB_PATH) {
    const p = process.env.DB_PATH;
    // DB_PATH нь api процессын cwd (api/)-д харьцангуй гэсэн гэрээтэй.
    return isAbsolute(p) ? p : resolve(join(ROOT, 'api'), p);
  }
  return null;
}

/**
 * ★ ЗӨВХӨН readOnly. Унавал ТАТГАЛЗАНА (бичих эрхээр нээх fallback БАЙХГҮЙ).
 * WAL DB-г readOnly нээхэд `-shm` файл уншигдах шаардлагатай — байхгүй бол
 * SQLite унана. Тэр үед хэрэглэгч DB-ийн ХУУЛБАР дээр ажиллуулна.
 */
function openReadOnly(path) {
  try {
    return new DatabaseSync(path, { readOnly: true });
  } catch (err) {
    console.error(`❌ DB-г READ-ONLY горимоор нээж чадсангүй: ${err?.message}`);
    console.error('   Бичих эрхээр нээх fallback ЗОРИУД БАЙХГҮЙ (диагностик скрипт).');
    console.error('   WAL-тай амьд DB бол `-shm`/`-wal`-ийн хамт ХУУЛБАР гаргаад');
    console.error('   тэр хуулбарыг API_DB_PATH-аар зааж ажиллуулна уу.');
    process.exit(1);
  }
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// ------------------------------------------------------------
//  Гол ажил
// ------------------------------------------------------------
function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return usage();

  if (!args.user || !/^\d+$/.test(String(args.user))) {
    console.error('❌ `--user <id>` ЗААВАЛ (бүхэл тоо). Бүх query per-user scope-логдоно.');
    process.exit(2);
  }
  const userId = Number(args.user);

  const dbPath = resolveDbPathFromEnv();
  if (!dbPath) {
    console.error('❌ DB зам тодорхойгүй: API_DB_PATH эсвэл DB_PATH env тавина уу.');
    console.error('   (Код дотор хатуу бичигдсэн зам ЗОРИУД БАЙХГҮЙ.)');
    process.exit(2);
  }
  if (!existsSync(dbPath)) {
    console.error(`❌ DB олдсонгүй: ${dbPath}`);
    process.exit(1);
  }

  const db = openReadOnly(dbPath);

  // --- Унших: гүйлгээ (ЗӨВХӨН энэ хэрэглэгчийн) ---
  //  ⚠️ `amount` ОГТ УНШИГДАХГҮЙ — тайланд санхүүгийн дүн гарах боломжгүй (§16).
  const txns = db.prepare(`
    SELECT id, txn_date, category, description, merchant_place, manually_edited
      FROM transactions
     WHERE user_id = ?
     ORDER BY txn_date, id
  `).all(userId);

  // --- Унших: сурсан override (classify.js-ийн ИЖИЛ эрэмбээр) ---
  //  ⚠️ `subcategory` нь миграц 018-д нэмэгдсэн. Хуучин snapshot/хуулбар дээр
  //  байхгүй байж болно — §13.4-ийн дагуу схем дутуу бол УНАХГҮЙ, graceful
  //  (тухайн багана зүгээр л NULL гэж тооцогдоно).
  const hasSubcat = db.prepare("SELECT 1 FROM pragma_table_info('category_overrides') WHERE name='subcategory'").get() != null;
  const overrides = db.prepare(`
    SELECT merchant_pattern, category${hasSubcat ? ', subcategory' : ', NULL AS subcategory'}
      FROM category_overrides
     WHERE user_id = ?
     ORDER BY created_at DESC
  `).all(userId);

  // --- Таарал ---
  const candidates = [];
  for (const t of txns) {
    const hay = `${t.description || ''} ${t.merchant_place || ''}`.toUpperCase();
    if (!hay.trim()) continue;
    const hit = PATTERNS.find((pat) => hay.includes(pat.p.toUpperCase()));
    if (!hit) continue;

    // classify.js-ийн override таарал ЯГ ИЖИЛ (normalizeMerchant + substring,
    // created_at DESC-ийн ЭХНИЙ таарал). Зөрвөл тайлан бодит зан төлөвийг
    // буруу тусгана.
    const norm = normalizeMerchant(t.description);
    const ov = norm ? overrides.find((o) => o.merchant_pattern && norm.includes(o.merchant_pattern)) : null;

    candidates.push({
      id: t.id,
      txn_date: t.txn_date,
      current_category: t.category ?? '(NULL / pending)',
      matched_pattern: hit.p,
      group: hit.group,
      weak: !!hit.weak,
      manually_edited: t.manually_edited === 1 ? 1 : 0,
      has_override: ov ? 1 : 0,
      override_category: ov ? ov.category : null,
      description: t.description || '',
    });
  }

  // --- Консол дүгнэлт ---
  const H = (s) => `\n── ${s} ${'─'.repeat(Math.max(0, 58 - s.length))}`;
  console.log(`\n«Аялал жуулчлал» нэр дэвшигчийн DRY-RUN тайлан (ЗӨВХӨН УНШИХ)`);
  console.log(`DB: ${dbPath}`);
  console.log(`Хэрэглэгч: ${userId} · уншсан гүйлгээ: ${txns.length} · override: ${overrides.length}`);
  console.log(`Хэв маяг: ${PATTERNS.length} (бүдэг: ${PATTERNS.filter((p) => p.weak).length})`);
  console.log(`\n★ НЭР ДЭВШИГЧ: ${candidates.length}`);

  if (candidates.length === 0) {
    console.log('   (таарал олдсонгүй — энэ DB-д аялалын мерчант БАЙХГҮЙ)');
  } else {
    const tally = (key) => {
      const m = new Map();
      for (const c of candidates) m.set(c[key], (m.get(c[key]) || 0) + 1);
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };

    console.log(H('ОДООГИЙН ангиллаар'));
    for (const [k, n] of tally('current_category')) console.log(`   ${String(n).padStart(4)}  ${k}`);

    console.log(H('Таарсан ХЭВ МАЯГААР'));
    for (const [k, n] of tally('matched_pattern')) {
      const weak = PATTERNS.find((p) => p.p === k)?.weak ? '  ⚠️ бүдэг' : '';
      console.log(`   ${String(n).padStart(4)}  ${k}${weak}`);
    }

    console.log(H('БҮЛГЭЭР'));
    for (const [k, n] of tally('group')) console.log(`   ${String(n).padStart(4)}  ${k}`);

    const manual = candidates.filter((c) => c.manually_edited === 1).length;
    const covered = candidates.filter((c) => c.has_override === 1).length;
    const weakOnly = candidates.filter((c) => c.weak).length;
    console.log(H('ХАМГААЛАХ ШААРДЛАГАТАЙ'));
    console.log(`   ${String(manual).padStart(4)}  manually_edited = 1  (★ АРИУН — ямар ч миграц хөндөх ЁСГҮЙ)`);
    console.log(`   ${String(covered).padStart(4)}  одоо байгаа override-оор хучигдсан (ingest дээр аль хэдийн шийдэгддэг)`);
    console.log(`   ${String(weakOnly).padStart(4)}  ЗӨВХӨН бүдэг хэв маягаар таарсан (гараар шалгах)`);
  }

  // --- (c) Нэр дэвшигчийн хэв маягт таарах одоо байгаа override ---
  console.log(H('Нэр дэвшигчийн хэв маягт таарах override'));
  const ovHits = overrides.filter((o) => {
    const mp = String(o.merchant_pattern || '').toUpperCase();
    return mp && PATTERNS.some((pat) => mp.includes(pat.p.toUpperCase()) || pat.p.toUpperCase().includes(mp));
  });
  if (ovHits.length === 0) console.log('   (байхгүй)');
  else for (const o of ovHits) {
    console.log(`   ${o.merchant_pattern}  →  ${o.category}${o.subcategory ? ` / ${o.subcategory}` : ''}`);
  }

  // --- (b) CSV (data/ нь gitignored) ---
  const outPath = args.out
    ? (isAbsolute(args.out) ? args.out : resolve(process.cwd(), args.out))
    : join(ROOT, 'data', `travel-candidates.${userId}.csv`);
  mkdirSync(dirname(outPath), { recursive: true });
  const head = 'id,txn_date,current_category,matched_pattern,manually_edited,has_override,description';
  const body = candidates.map((c) => [
    c.id, c.txn_date, c.current_category, c.matched_pattern,
    c.manually_edited, c.has_override, c.description,
  ].map(csvCell).join(','));
  writeFileSync(outPath, `${[head, ...body].join('\n')}\n`, 'utf8');
  console.log(`\nCSV: ${outPath}  (${candidates.length} мөр, ДҮН багана БАЙХГҮЙ)`);
  console.log('⚠️  DB-д ЮУ Ч БИЧЭЭГҮЙ (readOnly).\n');

  db.close();
}

main();
