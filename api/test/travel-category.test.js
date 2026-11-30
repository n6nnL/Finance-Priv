// ============================================================
//  api/test/travel-category.test.js — «Аялал жуулчлал ✈️» ангиллын
//  BACKEND гэрээ. ЖИНХЭНЭ createApp() + `:memory:` DB, HTTP түвшинд.
//
//  Энд шалгах зүйлс:
//    • `GET /api/categories` шинэ ангиллыг буцаана (гэрээ нь НЭРИЙН массив
//      хэвээр — метадата нэмэгдээгүй, хуучин хэрэглэгч эвдрээгүй),
//    • `PATCH /:id/category` үүнийг хүлээн авна; `applyToAll=true` → override
//      үүсч, ДАРААГИЙН ижил мерчантын гүйлгээ АВТОМАТААР ангилагдана,
//    • аялалын мерчант (MIAT/AGODA) ingest дээр keyword-оор ТААРАХГҮЙ →
//      `category=NULL, status='pending_review'` (ямар ч default хувин руу
//      ОРОХГҮЙ — «Бусад» ч, «Тээвэр» ч биш),
//    • ОРЛОГЫН мөрөнд аялал оноох оролдлого → 400 (applicability backstop),
//    • budget allocation шинэ ангиллыг хүлээн авна,
//    • ⚠️ МИГРАЦ НЭМЭГДЭЭГҮЙ: ангилал нэмэх нь схем хөндөхгүй; одоо байгаа
//      мөрүүдийн `category` ОГТ өөрчлөгдөөгүй.
// ============================================================

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../db.js';
import { createApp } from '../app.js';
import { hashPasswordSync } from '../auth/passwordHash.js';

const TRAVEL = 'Аялал жуулчлал';
const API_KEY = 'travel-test-key';
const JWT_SECRET = 'test-jwt-secret';
let server, baseUrl, db, OWNER;

const mockAi = { enabled: false, aiCategorize: async () => ({ category: 'other', confidence: 'low' }) };

before(async () => {
  db = createDb(':memory:');
  OWNER = db.createUser('admin', hashPasswordSync('testpw'), 'admin').id;
  const app = createApp({
    db, ai: mockAi, apiKey: API_KEY, jwtSecret: JWT_SECRET,
    allowRegister: true, localAuth: true, rateLimit: { windowSeconds: 60, max: 100000 },
  });
  await new Promise((r) => { server = app.listen(0, () => { baseUrl = `http://127.0.0.1:${server.address().port}`; r(); }); });
});
after(async () => { await new Promise((r) => server.close(r)); db.close(); });

const H = { 'Content-Type': 'application/json', 'X-API-Key': API_KEY };
const get = (p) => fetch(`${baseUrl}${p}`, { headers: H });
const post = (p, b) => fetch(`${baseUrl}${p}`, { method: 'POST', headers: H, body: JSON.stringify(b) });
const put = (p, b) => fetch(`${baseUrl}${p}`, { method: 'PUT', headers: H, body: JSON.stringify(b) });
const patch = (p, b) => fetch(`${baseUrl}${p}`, { method: 'PATCH', headers: H, body: JSON.stringify(b) });

let mid = 0;
async function seed(over = {}) {
  const body = {
    userId: OWNER, messageId: `<tv${++mid}>`, amount: 12000, currency: 'MNT',
    date: '2026-09-09', type: 'expense', description: '0930 ZZTRAVELUNKX', ...over,
  };
  const r = await post('/api/transactions', body);
  const j = await r.json();
  assert.equal(r.status, 201, `seed амжилтгүй: ${r.status} ${JSON.stringify(j)}`);
  return j.id;
}
const row = async (id) => (await (await get(`/api/transactions/${id}`)).json()).data;

// ---------- Жагсаалтын endpoint ----------

test('GET /api/categories — шинэ ангилал гарна, ГЭРЭЭ нь НЭРИЙН массив хэвээр', async () => {
  const j = await (await get('/api/categories')).json();
  assert.ok(Array.isArray(j.categories));
  assert.equal(j.categories.length, 13);
  assert.ok(j.categories.includes(TRAVEL));
  // ★ Back-compat: элемент бүр нь STRING (объект БИШ) — dashboard/App.jsx нь
  //   нэрийн массив гэж хэрэглэдэг, шинэ ангилал нэмэх нь түүнийг эвдэх ЁСГҮЙ.
  for (const c of j.categories) assert.equal(typeof c, 'string');
  // Эрэмбэ: ТӨГСГӨЛД
  assert.equal(j.categories[12], TRAVEL);
});

// ---------- Ingest: keyword ТААРАХГҮЙ → pending_review ----------

test('★ аялалын мерчант ingest дээр keyword-оор ТААРАХГҮЙ → pending_review', async () => {
  for (const desc of ['0930 MIAT', 'AGODA.COM', 'HUNNU AIR', 'УБТЗ КАСС', 'АВТОВОКЗАЛ']) {
    const id = await seed({ description: desc });
    const r = await row(id);
    assert.equal(r.category, null, `"${desc}" → category NULL байх ёстой (гарсан: ${r.category})`);
    assert.equal(r.status, 'pending_review', `"${desc}" → pending_review байх ёстой`);
    // ★ Ямар ч ӨГӨГДМӨЛ хувин руу ОРОХГҮЙ
    assert.notEqual(r.category, 'Бусад');
    assert.notEqual(r.category, 'Тээвэр');
    assert.notEqual(r.category, TRAVEL);
  }
});

test('«Тээвэр»-ийн ingest зан төлөв ӨӨРЧЛӨГДӨӨГҮЙ (keyword устгаагүй)', async () => {
  const id = await seed({ description: '0930 TAXI UBCAB' });
  const r = await row(id);
  assert.equal(r.category, 'Тээвэр');
  assert.equal(r.status, 'classified');
});

// ---------- PATCH + applyToAll → override → авто-ангилал ----------

test('★ PATCH нь аялалыг хүлээн авна; applyToAll=true → override → ДАРААГИЙН ижил мерчант АВТО', async () => {
  const merchant = '0930 ZZAEROMONGX';
  const first = await seed({ description: merchant });
  assert.equal((await row(first)).status, 'pending_review');

  // 1) Хэрэглэгч аялал гэж баталгаажуулж, applyToAll-ыг ТОДОРХОЙ сонгов
  const r = await patch(`/api/transactions/${first}/category`, {
    category: TRAVEL, applyToAll: true, merchantPlace: 'Онгоцны тийз',
  });
  const j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));

  const after = await row(first);
  assert.equal(after.category, TRAVEL);
  assert.equal(after.status, 'classified');
  assert.equal(after.manually_edited, 1);
  assert.equal(after.subcategory, null, 'дэд ангилал ХЭЗЭЭ Ч автоматаар оногдохгүй');

  // 2) Override бичигдсэн эсэх
  const ov = await (await get('/api/overrides')).json();
  assert.ok(ov.data.some((o) => o.category === TRAVEL), 'аялалын override үүсэх ёстой');

  // 3) ★ ДАРААГИЙН ижил мерчантын гүйлгээ АВТОМАТААР ангилагдана
  const second = await seed({ description: merchant });
  const sRow = await row(second);
  assert.equal(sRow.category, TRAVEL, 'override-оор авто-ангилагдах ёстой');
  assert.equal(sRow.status, 'classified');
  assert.equal(sRow.subcategory, null);
});

test('ОРЛОГЫН мөрөнд аялал оноох → 400 (applicability backstop)', async () => {
  const id = await seed({ description: '0930 ZZINCTRAVX', type: 'income' });
  const r = await patch(`/api/transactions/${id}/category`, { category: TRAVEL });
  assert.equal(r.status, 400);
  const j = await r.json();
  assert.match(j.error, /тохирохгүй/);
  // Мөр ХӨНДӨГДӨӨГҮЙ
  assert.equal((await row(id)).category, 'Орлого');
});

test('аялалд дэд ангилал ИЛГЭЭВЭЛ → 400 (fail-closed), мөр ХӨНДӨГДӨХГҮЙ', async () => {
  const id = await seed({ description: '0930 ZZSUBTRAVX' });
  const r = await patch(`/api/transactions/${id}/category`, { category: TRAVEL, subcategory: 'Онгоц' });
  assert.equal(r.status, 400);
  const before = await row(id);
  assert.equal(before.category, null, 'татгалзсан PATCH мөрийг хөндөх ЁСГҮЙ');
  assert.equal(before.status, 'pending_review');
});

// ---------- POST /api/overrides ----------

test('POST /api/overrides нь аялалыг хүлээн авна (зарлагын ангилал)', async () => {
  const r = await post('/api/overrides', { merchantPattern: 'ZZTOURPATTERNX', category: TRAVEL });
  assert.equal(r.status, 201, JSON.stringify(await r.json()));
});

// ---------- Budget ----------

test('budget allocation шинэ ангиллыг хүлээн авна (PUT /budget-allocations)', async () => {
  const r = await put('/api/budget-allocations', {
    allocations: [{ category: TRAVEL, percent: 6 }, { category: 'Хүнсний зүйл', percent: 13 }],
  });
  assert.equal(r.status, 200, JSON.stringify(await r.json()));
  const j = await (await get('/api/budget-allocations')).json();
  assert.equal(j.allocations.find((a) => a.category === TRAVEL)?.percent, 6);
});

test('budget-status-ийн byCategory нь аялалын зарцуулалтыг гаргана', async () => {
  const id = await seed({ description: '0930 ZZBUDTRAVX', amount: 55000, date: new Date().toISOString().slice(0, 10) });
  await patch(`/api/transactions/${id}/category`, { category: TRAVEL });
  const bs = await (await get('/api/budget-status')).json();
  assert.ok(Array.isArray(bs.byCategory));
  // ★ BudgetTracker нь ангиллын жагсаалтаа ЭНЭ хариунаас (∪ allocations)
  //   гаргадаг тул аялал энд гарч байх нь UI-д өөрөө харагдах баталгаа.
  assert.ok(bs.byCategory.some((c) => c.category === TRAVEL),
    'аялалын зарцуулалт budget-status-д гарах ёстой');
});

// ---------- Схем: МИГРАЦ НЭМЭГДЭЭГҮЙ ----------

test('★ ангилал нэмэх нь СХЕМ хөндөөгүй — enum/lookup хүснэгт БАЙХГҮЙ', () => {
  // `transactions.category` нь чөлөөт TEXT; ангиллын lookup хүснэгт байхгүй
  // тул шинэ ангилал нэмэхэд МИГРАЦ ОГТ ШААРДАХГҮЙ (db429f6-ийн миграц 018
  // нь ЗӨВХӨН дэд ангиллын `subcategory` баганад зориулагдсан байсан).
  const tables = db._raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
  assert.ok(!tables.includes('categories'), 'ангиллын lookup хүснэгт БАЙХ ЁСГҮЙ');
  const col = db._raw.prepare("PRAGMA table_info(transactions)").all().find((c) => c.name === 'category');
  assert.equal(col.type, 'TEXT');
  assert.equal(col.notnull, 0, 'category нь nullable хэвээр (pending_review-д NULL)');
});
