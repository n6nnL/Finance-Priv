// ============================================================
//  test/currency-settings.test.js — ★ ЯМАР Ч ВАЛЮТЫН захиалга (settings)
//
//  Гол баталгаанууд:
//    • ХУУЧИН `{amountUsd}` мөр DB-д ХЭВЭЭР байж, УНШИХ үед шинэ хэлбэрт
//      хөрвүүлэгдэнэ — DB-д bulk UPDATE ХИЙГДЭХГҮЙ (өгөгдөл ариун).
//    • Тэр хөрвүүлэлт `/budget-status`-ийн нийт дүнг ХЭЗЭЭ Ч хөндөхгүй
//      (захиалга нь төлөвлөлт; budget-status нь БОДИТ гүйлгээ).
//    • MNT захиалга 1:1 (ханш шаардахгүй), EUR нь `eurMnt`-ийг хэрэглэнэ.
//    • PUT нь ТАНИХГҮЙ валютыг ТАТГАЛЗАНА (`.strict()` хэвээр).
//
//  in-memory DB; жинхэнэ createApp() дээр HTTP түвшинд.
// ============================================================

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../db.js';
import { createApp } from '../app.js';
import { hashPasswordSync } from '../auth/passwordHash.js';
import { toMnt } from '../../config/currency.js';

const API_KEY = 'currency-test-key';
const JWT_SECRET = 'test-jwt-secret';
let server, baseUrl, db, OWNER;

before(async () => {
  db = createDb(':memory:');
  OWNER = db.createUser('admin', hashPasswordSync('testpw'), 'admin').id;
  const app = createApp({
    db, apiKey: API_KEY, jwtSecret: JWT_SECRET, allowRegister: true, localAuth: true,
    rateLimit: { windowSeconds: 60, max: 100000 },
  });
  await new Promise((r) => { server = app.listen(0, () => { baseUrl = `http://127.0.0.1:${server.address().port}`; r(); }); });
});
after(async () => { await new Promise((r) => server.close(r)); db.close(); });

const H = { 'Content-Type': 'application/json', 'X-API-Key': API_KEY };
const reqJson = (path, method, body, headers = H) =>
  fetch(`${baseUrl}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });

const getSettings = async () => (await (await reqJson('/api/settings', 'GET')).json()).settings;

const BASE = { salaryAmount: 3000000, paydayDay: 15, usdMnt: 3578, eurMnt: 4120, categoryAllocations: [] };

// ── Хуучин хэлбэр: уншихад normalize, DB-д бичилтгүй ─────────────────────

test('★ ХУУЧИН {amountUsd} мөрийг GET нь {amount, currency:"USD"} болгож normalize хийнэ', async () => {
  // Хуучин хэлбэрийг DB-д ШУУД (route-ийн normalize-ийг тойрч) тавина —
  // production-д байгаа legacy мөрийг дүрсэлнэ.
  db.saveSettings(OWNER, {
    ...BASE,
    subscriptions: [{ name: 'Netflix', day: 7, amountUsd: 3.99 }],
  });

  const settings = await getSettings();
  assert.deepEqual(settings.subscriptions, [
    { name: 'Netflix', day: 7, amount: 3.99, currency: 'USD' },
  ]);
});

test('★ normalize нь DB-г ДАХИН БИЧИХГҮЙ — хадгалсан JSON хуучин чигээрээ', async () => {
  db.saveSettings(OWNER, {
    ...BASE,
    subscriptions: [{ name: 'Netflix', day: 7, amountUsd: 3.99 }],
  });
  // Хоёр удаа уншсан ч (normalize хоёр удаа ажиллана) хадгалагдсан хэлбэр
  // ХӨНДӨГДӨХГҮЙ — getSettings нь зөвхөн SELECT.
  await getSettings();
  await getSettings();
  const raw = db._raw.prepare('SELECT data FROM user_settings WHERE user_id = ?').get(OWNER);
  const saved = JSON.parse(raw.data);
  assert.deepEqual(saved.subscriptions, [{ name: 'Netflix', day: 7, amountUsd: 3.99 }],
    'DB дээрх хуучин хэлбэр ХЭВЭЭР байх ёстой (bulk UPDATE БАЙХГҮЙ)');
});

test('★ legacy захиалгын normalize нь /budget-status-ийн нийт дүнг ХӨНДӨХГҮЙ', async () => {
  // Циклийн дотор бодит зарлага нэмнэ (захиалгаас ТУСДАА эх сурвалж).
  const today = new Date().toISOString().slice(0, 10);
  const push = await reqJson('/api/transactions', 'POST', {
    userId: OWNER, messageId: `cur-base-${Date.now()}`, date: today, amount: 50000,
    type: 'expense', currency: 'MNT', description: 'KHANBRAU', accountLast4: '1234',
  });
  assert.equal(push.status, 201, 'бодит зарлага бүртгэгдсэн байх ёстой');

  // (1) Захиалга ХООСОН үеийн budget-status
  db.saveSettings(OWNER, { ...BASE, subscriptions: [] });
  const before = await (await reqJson('/api/budget-status', 'GET')).json();
  assert.ok(before.totalSpend > 0, 'суурь нь ТЭГ БИШ байх ёстой (тест ач холбогдолтой байхын тулд)');

  // (2) ХУУЧИН хэлбэрийн захиалга нэмэв → normalize ажиллана
  db.saveSettings(OWNER, { ...BASE, subscriptions: [{ name: 'Netflix', day: 7, amountUsd: 3.99 }] });
  const afterLegacy = await (await reqJson('/api/budget-status', 'GET')).json();

  // (3) ШИНЭ хэлбэрийн ижил захиалга
  db.saveSettings(OWNER, { ...BASE, subscriptions: [{ name: 'Netflix', day: 7, amount: 3.99, currency: 'USD' }] });
  const afterNew = await (await reqJson('/api/budget-status', 'GET')).json();

  assert.equal(afterLegacy.totalSpend, before.totalSpend);
  assert.equal(afterNew.totalSpend, before.totalSpend);
  assert.deepEqual(afterLegacy.byCategory, before.byCategory);
  assert.deepEqual(afterNew.byCategory, before.byCategory);
  assert.deepEqual(afterLegacy.cycle, before.cycle);
});

// ── PUT: шинэ хэлбэр, бүх валют ──────────────────────────────────────────

test('MNT захиалга: 1:1 тоологдоно (ханш шаардахгүй) ба хэвээр хадгалагдана', async () => {
  const put = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'Түрээс', day: 1, amount: 900000, currency: 'MNT' }],
  });
  assert.equal(put.status, 200);
  const settings = await getSettings();
  assert.deepEqual(settings.subscriptions, [{ name: 'Түрээс', day: 1, amount: 900000, currency: 'MNT' }]);
  // MNT → MNT нь ханшаас ҮЛ ХАМААРЧ дүнг хөндөхгүй
  assert.equal(toMnt(900000, 'MNT', settings), 900000);
  assert.equal(toMnt(900000, 'MNT', null), 900000);
});

test('EUR захиалга: тохиргооны eurMnt-ийг хэрэглэнэ (usdMnt-ийг БИШ)', async () => {
  const put = await reqJson('/api/settings', 'PUT', {
    ...BASE, usdMnt: 3578, eurMnt: 4120,
    subscriptions: [{ name: 'Hetzner', day: 5, amount: 10, currency: 'EUR' }],
  });
  assert.equal(put.status, 200);
  const settings = await getSettings();
  assert.deepEqual(settings.subscriptions, [{ name: 'Hetzner', day: 5, amount: 10, currency: 'EUR' }]);
  assert.equal(toMnt(10, 'EUR', settings), 41200, 'eurMnt-ээр бодогдох ёстой');
  assert.notEqual(toMnt(10, 'EUR', settings), toMnt(10, 'USD', settings));
});

test('USD захиалга: шинэ хэлбэрээр PUT → хэвээр хадгалагдана', async () => {
  const put = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'Claude', day: 25, amount: 20, currency: 'USD' }],
  });
  assert.equal(put.status, 200);
  const settings = await getSettings();
  assert.deepEqual(settings.subscriptions, [{ name: 'Claude', day: 25, amount: 20, currency: 'USD' }]);
  assert.equal(toMnt(20, 'USD', settings), 71560);
});

test('currency дутуу бол MNT гэж үзнэ (шинэ мөрний default)', async () => {
  const put = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'Гэрийн зардал', day: 10, amount: 120000 }],
  });
  assert.equal(put.status, 200);
  const settings = await getSettings();
  assert.deepEqual(settings.subscriptions, [{ name: 'Гэрийн зардал', day: 10, amount: 120000, currency: 'MNT' }]);
});

test('ХУУЧИН хэлбэрээр PUT ч хүлээж авна, гэхдээ ШИНЭ хэлбэрт хөрвүүлж persist', async () => {
  const put = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'Spotify', day: 3, amountUsd: 9.99 }],
  });
  assert.equal(put.status, 200);
  const raw = db._raw.prepare('SELECT data FROM user_settings WHERE user_id = ?').get(OWNER);
  assert.deepEqual(JSON.parse(raw.data).subscriptions,
    [{ name: 'Spotify', day: 3, amount: 9.99, currency: 'USD' }],
    'PUT-ээр дайрсан мөр нь ШИНЭ хэлбэрээр persist болно');
});

// ── PUT: татгалзах кейсүүд ───────────────────────────────────────────────

test('★ PUT нь ТАНИХГҮЙ валютыг ТАТГАЛЗАНА (400, мөр хадгалагдахгүй)', async () => {
  const good = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'Хадгалагдсан', day: 2, amount: 1000, currency: 'MNT' }],
  });
  assert.equal(good.status, 200);

  for (const bad of ['GBP', 'JPY', 'mnt', 'usd', '', 'MNT ', 1, null]) {
    const r = await reqJson('/api/settings', 'PUT', {
      ...BASE, subscriptions: [{ name: 'Буруу', day: 2, amount: 1000, currency: bad }],
    });
    assert.equal(r.status, 400, `currency=${JSON.stringify(bad)} татгалзах ёстой`);
    const body = await r.json();
    assert.equal(body.status, 'error');
    assert.ok(Array.isArray(body.details), 'details массив байх ёстой');
  }

  // Татгалзсан хүсэлтүүд тохиргоог ХӨНДӨӨГҮЙ байх
  const settings = await getSettings();
  assert.deepEqual(settings.subscriptions, [{ name: 'Хадгалагдсан', day: 2, amount: 1000, currency: 'MNT' }]);
});

test('PUT: amount ба amountUsd ЗЭРЭГ → 400 (хоёрдмол утга)', async () => {
  const r = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'X', day: 2, amount: 10, currency: 'USD', amountUsd: 10 }],
  });
  assert.equal(r.status, 400);
});

test('PUT: дүн огт байхгүй → 400', async () => {
  const r = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'X', day: 2, currency: 'USD' }],
  });
  assert.equal(r.status, 400);
});

test('PUT: amountUsd + currency хамт → 400 (хуучин хэлбэр нь ҮРГЭЛЖ USD)', async () => {
  const r = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'X', day: 2, amountUsd: 10, currency: 'EUR' }],
  });
  assert.equal(r.status, 400);
});

test('.strict() ХЭВЭЭР — захиалгын танихгүй талбар → 400', async () => {
  const r = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'X', day: 2, amount: 10, currency: 'MNT', amountEur: 5 }],
  });
  assert.equal(r.status, 400);
});

test('PUT: сөрөг дүн → 400', async () => {
  const r = await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'X', day: 2, amount: -1, currency: 'MNT' }],
  });
  assert.equal(r.status, 400);
});

test('per-user isolation: өөр хэрэглэгчийн захиалга хөндөгдөхгүй', async () => {
  const reg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'cur-b@test.mn', password: 'pass1234' }),
  });
  assert.equal(reg.status, 201);
  const bHdr = { Authorization: `Bearer ${(await reg.json()).accessToken}` };

  await reqJson('/api/settings', 'PUT', {
    ...BASE, subscriptions: [{ name: 'Өөрийн', day: 4, amount: 7, currency: 'EUR' }],
  }, bHdr);

  const mine = await getSettings();
  assert.equal(mine.subscriptions.some((s) => s.name === 'Өөрийн'), false);

  const theirs = (await (await reqJson('/api/settings', 'GET', null, bHdr)).json()).settings;
  assert.deepEqual(theirs.subscriptions, [{ name: 'Өөрийн', day: 4, amount: 7, currency: 'EUR' }]);
});
