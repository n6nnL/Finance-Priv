// ============================================================
//  test/travelDryrun.test.js — `scripts/travel-candidates.dryrun.mjs` нь
//  DB-д ТЭГ БИЧИЛТ хийдгийг НОТОЛНО (Phase 0-ийн гол баталгаа)
//
//  ЯАГААД: production DB дээр хэрэглэгчийн ГАРААР оруулсан өгөгдөл (ангилал,
//  override, note, merchant_place) нь АРИУН. Диагностик скрипт нэг мөр ч
//  өөрчлөх ЁСГҮЙ. Коммент дээрх тангараг хангалтгүй — машинаар шалгана.
//
//  АРГА: түр зуурын fixture DB (temp файл, production-той ХОЛБООГҮЙ) үүсгээд
//  скриптийг жинхэнэ child process-оор ажиллуулж, өмнө/дараах байдлыг
//  бит-түвшинд (SHA-256) ба мөр-түвшинд (бүх мөрийн JSON) харьцуулна.
//
//  ⚠️ Fixture дотор БОДИТ дүн/имэйл/нууц БАЙХГҮЙ (§16) — `amount` нь 1 гэсэн
//     нэрлэсэн утга, мерчант нэрүүд нь зохиомол.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts', 'travel-candidates.dryrun.mjs');

/** Скриптийн уншдаг багануудыг агуулсан хамгийн бага fixture DB. */
function makeFixture(dir) {
  const dbPath = join(dir, 'fixture.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      txn_date TEXT,
      category TEXT,
      description TEXT,
      merchant_place TEXT,
      manually_edited INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE category_overrides (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      merchant_pattern TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);
  const ins = db.prepare(
    'INSERT INTO transactions (user_id, amount, txn_date, category, description, merchant_place, manually_edited) VALUES (?,?,?,?,?,?,?)'
  );
  // Таарах мөрүүд (бүлэг бүрээс)
  ins.run(1, 1, '2026-03-01', null, '0930 MIAT', null, 0);
  ins.run(1, 1, '2026-03-02', 'Бусад', 'AGODA.COM', null, 0);
  ins.run(1, 1, '2026-03-03', 'Тээвэр', 'UB HOTEL', null, 1); // manually_edited=1
  ins.run(1, 1, '2026-03-04', 'Бусад', 'ZZ TRAIN', 'УБТЗ касс', 0); // merchant_place-ээр таарна
  // Таарах ЁСГҮЙ мөрүүд — өргөн токены урхийн регресс
  ins.run(1, 1, '2026-03-05', 'Гадуур хооллолт', 'EB -HAIRTAI SHUU', null, 0); // 'air' дотор нуугдсан
  ins.run(1, 1, '2026-03-06', 'Тээвэр', 'АВТО ЗАСВАР-ХХХ', null, 0);           // 'АВТО' ≠ АВТОВОКЗАЛ
  ins.run(1, 1, '2026-03-07', 'Хүнсний зүйл', '0930 ZAIRMBOM', null, 0);        // зайрмаг
  // ӨӨР хэрэглэгчийн мөр — per-user тусгаарлалтын регресс
  ins.run(2, 1, '2026-03-08', null, 'HUNNU AIR', null, 0);

  db.prepare('INSERT INTO category_overrides (user_id, merchant_pattern, category) VALUES (?,?,?)')
    .run(1, 'AGODA', 'Бусад');
  db.close();
  return dbPath;
}

/** DB-ийн БҮХ мөр + файлын SHA-256 — "юу ч өөрчлөгдөөгүй"-г батлах хос хэмжүүр. */
function snapshot(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const rows = {
    transactions: db.prepare('SELECT * FROM transactions ORDER BY id').all(),
    category_overrides: db.prepare('SELECT * FROM category_overrides ORDER BY id').all(),
  };
  db.close();
  return {
    json: JSON.stringify(rows),
    sha: createHash('sha256').update(readFileSync(dbPath)).digest('hex'),
  };
}

function runScript(dbPath, dir, extra = []) {
  return spawnSync(process.execPath, [SCRIPT, '--user', '1', '--out', join(dir, 'out.csv'), ...extra], {
    cwd: ROOT,
    env: { ...process.env, API_DB_PATH: dbPath, DB_PATH: '' },
    encoding: 'utf8',
  });
}

test('★ dry-run скрипт DB-д ТЭГ БИЧИЛТ хийнэ (мөр ба файлын hash ИЖИЛ)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'travel-dryrun-'));
  try {
    const dbPath = makeFixture(dir);
    const before = snapshot(dbPath);

    const r = runScript(dbPath, dir);
    assert.equal(r.status, 0, `скрипт унасан: ${r.stderr}`);

    const after = snapshot(dbPath);
    assert.equal(after.json, before.json, 'DB-ийн МӨРҮҮД өөрчлөгдсөн байна!');
    assert.equal(after.sha, before.sha, 'DB ФАЙЛ (hash) өөрчлөгдсөн байна!');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('нэр дэвшигчийг зөв олно: өргөн токенд таарахгүй, өөр хэрэглэгчийг хүрэхгүй', () => {
  const dir = mkdtempSync(join(tmpdir(), 'travel-dryrun-'));
  try {
    const dbPath = makeFixture(dir);
    const r = runScript(dbPath, dir);
    assert.equal(r.status, 0, r.stderr);

    const csvPath = join(dir, 'out.csv');
    assert.ok(existsSync(csvPath), 'CSV бичигдээгүй');
    const lines = readFileSync(csvPath, 'utf8').trim().split('\n');
    const head = lines[0];
    const body = lines.slice(1);

    // Багана нь ЯГ спекийн дарааллаар, ДҮН багана БАЙХГҮЙ
    assert.equal(head, 'id,txn_date,current_category,matched_pattern,manually_edited,has_override,description');
    assert.ok(!/amount/i.test(head), 'CSV-д дүнгийн багана байх ЁСГҮЙ (§16)');

    // user_id=1-ийн 4 таарал (MIAT / AGODA / HOTEL / УБТЗ)
    assert.equal(body.length, 4, `4 нэр дэвшигч байх ёстой, гарсан: ${body.length}\n${body.join('\n')}`);

    // Өргөн токены урхи — эдгээр ХЭЗЭЭ Ч таарах ЁСГҮЙ
    for (const bad of ['HAIRTAI', 'ZAIRM', 'АВТО ЗАСВАР']) {
      assert.ok(!body.some((l) => l.includes(bad)), `"${bad}" таарсан — хэв маяг хэт өргөн`);
    }
    // Per-user тусгаарлалт: user 2-ийн HUNNU мөр ОРОХГҮЙ
    assert.ok(!body.some((l) => l.includes('HUNNU')), 'өөр хэрэглэгчийн мөр орсон (§13.1)');

    // Override хучилт зөв тэмдэглэгдсэн (AGODA → override байгаа)
    const agoda = body.find((l) => l.includes('AGODA'));
    assert.ok(agoda, 'AGODA мөр олдсонгүй');
    assert.equal(agoda.split(',')[6 - 1], '1', 'AGODA-д has_override=1 байх ёстой');

    // manually_edited=1 мөр тайланд тэмдэглэгдсэн
    const hotel = body.find((l) => l.includes('HOTEL'));
    assert.ok(hotel, 'HOTEL мөр олдсонгүй');
    assert.equal(hotel.split(',')[5 - 1], '1', 'HOTEL-д manually_edited=1 байх ёстой');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--user БАЙХГҮЙ бол ТАТГАЛЗАНА (per-user scope ЗААВАЛ)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'travel-dryrun-'));
  try {
    const dbPath = makeFixture(dir);
    const r = spawnSync(process.execPath, [SCRIPT], {
      cwd: ROOT, env: { ...process.env, API_DB_PATH: dbPath, DB_PATH: '' }, encoding: 'utf8',
    });
    assert.notEqual(r.status, 0, '--user-гүйгээр ажиллах ЁСГҮЙ');
    assert.match(r.stderr, /--user/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('DB зам env-гүй бол ТАТГАЛЗАНА (кодод хатуу зам БАЙХГҮЙ)', () => {
  const env = { ...process.env };
  delete env.API_DB_PATH;
  delete env.DB_PATH;
  const r = spawnSync(process.execPath, [SCRIPT, '--user', '1'], { cwd: ROOT, env, encoding: 'utf8' });
  assert.notEqual(r.status, 0, 'env-гүйгээр ажиллах ЁСГҮЙ');
  assert.match(r.stderr, /API_DB_PATH|DB_PATH/);
});
