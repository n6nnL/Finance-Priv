// ============================================================
//  test/by-category-drilldown.test.js — 021: «Мөнгө юунд урссан» картын
//  ангиллын мөрийг газар дээрээ нээх (accordion) drill-down-ийн BACKEND ГЭРЭЭ.
//  ЖИНХЭНЭ createApp() + `:memory:` DB, HTTP түвшинд.
//
//  ★ ЗААГ 1 (ХАМГИЙН ЧУХАЛ — «НИЙЛБЭР ТААРНА»): drill-down-ийн буцаасан
//    мөрүүдийн ЦЭВЭР дүнгийн (amount − excluded_amount) нийлбэр нь
//    `/analytics/by-category`-ийн тэр хувингийн `total`-той ЯГ ТЭНЦЭХ, мөрийн
//    тоо нь `count`-той ЯГ ТЭНЦЭХ ёстой. Хэрэв хоёр query-д predicate
//    давхардуулж бичвэл яг энэ тест унана.
//  ★ ЗААГ 2: хамруулах дүрэм by-category-тай ИЖИЛ — БҮРЭН хасагдсан мөр
//    ОРОХГҮЙ, ХЭСЭГЧИЛСЭН хасалттай мөр ОРНО (бүтэн `amount` + `excluded_amount`
//    хоёуланг буцаана), ТӨСЛИЙН мөр ОРОХГҮЙ, ОРЛОГО ОРОХГҮЙ, `txn_date` NULL
//    мөр ОРОХГҮЙ.
//  ★ ЗААГ 3: 'Ангилаагүй' псевдо-хувин — `category IS NULL` БОЛОН
//    `status='pending_review'` мөрүүд ТЭНД орох (ба өөрийн ангилалд ОРОХГҮЙ).
//  ★ ЗААГ 4: per-user isolation — өөр хэрэглэгчийн мөр ХЭЗЭЭ Ч буцахгүй.
// ============================================================

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../db.js';
import { createApp } from '../app.js';
import { hashPasswordSync } from '../auth/passwordHash.js';
import { createJwt } from '../auth/jwt.js';

const API_KEY = 'drill-test-key';
const JWT_SECRET = 'drill-test-jwt';
const DINING = 'Гадуур хооллолт';
const TRANSPORT = 'Тээвэр';
const UNCLASSIFIED = 'Ангилаагүй';
const M = '2026-06';

let server, baseUrl, db, jwt;

before(async () => {
  db = createDb(':memory:');
  db.createUser('owner@t.st', hashPasswordSync('pw'), 'admin'); // owner = id 1
  const app = createApp({ db, apiKey: API_KEY, jwtSecret: JWT_SECRET, rateLimit: { windowSeconds: 60, max: 100000 } });
  await new Promise((r) => { server = app.listen(0, () => { baseUrl = `http://127.0.0.1:${server.address().port}`; r(); }); });
  jwt = createJwt({ secret: JWT_SECRET, accessTtl: '1h' });
});
after(async () => { await new Promise((r) => server.close(r)); db.close(); });

const bearer = (t) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${t}` });
const call = (path, method = 'GET', body, headers) =>
  fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
const j = async (r) => r.json();

let mid = 0;
function newUser(tag) {
  const id = db.createUser(`${tag}@t.st`, hashPasswordSync('pw'), 'user').id;
  return { id, tk: jwt.signAccess(db.getUserById(id)) };
}
function seedTxn(userId, over = {}) {
  const { id } = db.insertTransaction({
    userId, messageId: `<dd${++mid}>`, amount: 1000, currency: 'MNT',
    date: `${M}-10`, type: 'expense', description: 'X',
    category: DINING, status: 'classified', balance: null, ...over,
  });
  return id;
}

/** by-category-ийн тухайн хувингийн {total, count}. Байхгүй бол null. */
async function bucket(tk, month, category) {
  const body = await j(await call(`/api/analytics/by-category?month=${month}`, 'GET', null, bearer(tk)));
  return body.byCategory.find((r) => r.category === category) || null;
}
/** drill-down хариу. */
const drill = async (tk, month, category) =>
  j(await call(`/api/analytics/by-category/transactions?month=${month}&category=${encodeURIComponent(category)}`,
    'GET', null, bearer(tk)));

const netSum = (rows) => rows.reduce((s, r) => s + (r.amount - (r.excluded_amount || 0)), 0);

// ---------- ЗААГ 1 + 2: нийлбэр ТААРНА, хамруулалт ИЖИЛ ----------

test('★ drill-down-ийн цэвэр нийлбэр ба мөрийн тоо нь by-category-ийн хувинтай ЯГ ТЭНЦЭНЭ', async () => {
  const u = newUser('sum');
  seedTxn(u.id, { amount: 10000 });
  seedTxn(u.id, { amount: 25000 });
  // ХЭСЭГЧИЛСЭН хасалт — мөр ОРНО, гэхдээ цэвэр дүнгээрээ тоологдоно
  const partial = seedTxn(u.id, { amount: 40000 });
  assert.equal((await call(`/api/transactions/${partial}/exclusion`, 'PATCH', { excludedAmount: 15000 }, bearer(u.tk))).status, 200);
  // БҮРЭН хасагдсан — ХОЁУЛАНД (хувин ба drill-down) ОРОХГҮЙ
  const full = seedTxn(u.id, { amount: 7000 });
  assert.equal((await call(`/api/transactions/${full}/exclusion`, 'PATCH', { excluded: true }, bearer(u.tk))).status, 200);

  const b = await bucket(u.tk, M, DINING);
  const d = await drill(u.tk, M, DINING);
  assert.equal(d.status, 'ok');
  assert.equal(d.month, M);
  assert.equal(d.category, DINING);
  // ★ Гол шалгуур
  assert.equal(netSum(d.rows), b.total, '★ цэвэр нийлбэр нь хувингийн total-той тэнцэх ЁСТОЙ');
  assert.equal(d.rows.length, b.count, '★ мөрийн тоо нь хувингийн count-той тэнцэх ЁСТОЙ');
  assert.equal(d.total, b.total, 'хариуны total нь хувингийн total');
  assert.equal(d.count, b.count, 'хариуны count нь хувингийн count');
  assert.equal(b.total, 10000 + 25000 + (40000 - 15000));
  assert.equal(b.count, 3, 'БҮРЭН хасагдсан мөр count-д ОРОХГҮЙ');
  // Хэсэгчилсэн мөр нь БҮТЭН amount + хасагдсан хэсгээрээ хамт буцна
  const p = d.rows.find((r) => r.id === partial);
  assert.deepEqual([p.amount, p.excluded_amount], [40000, 15000]);
  assert.equal(d.rows.some((r) => r.id === full), false, 'БҮРЭН хасагдсан мөр ОРОХГҮЙ');
});

test('★ СОНГОСОН САР дахь БҮХ хувин нэг бүрчлэн тэнцэнэ (нийт нь totalExpense-тэй ч тэнцэнэ)', async () => {
  const u = newUser('allbuckets');
  seedTxn(u.id, { amount: 3000 });
  seedTxn(u.id, { amount: 4500, category: TRANSPORT });
  seedTxn(u.id, { amount: 800, category: 'Бусад' });
  seedTxn(u.id, { amount: 2200, category: null, status: 'pending_review' });
  const part = seedTxn(u.id, { amount: 9000, category: TRANSPORT });
  await call(`/api/transactions/${part}/exclusion`, 'PATCH', { excludedAmount: 1000 }, bearer(u.tk));

  const body = await j(await call(`/api/analytics/by-category?month=${M}`, 'GET', null, bearer(u.tk)));
  assert.ok(body.byCategory.length >= 4);
  let grand = 0;
  for (const row of body.byCategory) {
    const d = await drill(u.tk, M, row.category);
    assert.equal(netSum(d.rows), row.total, `★ «${row.category}» хувингийн нийлбэр зөрөв`);
    assert.equal(d.rows.length, row.count, `★ «${row.category}» хувингийн тоо зөрөв`);
    grand += netSum(d.rows);
  }
  assert.equal(grand, body.totalExpense, '★ бүх хувингийн нийлбэр = сарын totalExpense');
});

test('ТӨСЛИЙН гүйлгээ, ОРЛОГО, txn_date NULL мөр — хувинд ч, drill-down-д ч ОРОХГҮЙ', async () => {
  const u = newUser('excl');
  seedTxn(u.id, { amount: 5000 });
  // Орлого (ангилал нь зарлагын ангилал байсан ч type-аар шүүгдэнэ)
  seedTxn(u.id, { amount: 90000, type: 'income', category: 'Орлого' });
  // txn_date NULL (§14 — сурталчилгааны и-мэйлээс үүссэн хиймэл мөрийн шинж)
  seedTxn(u.id, { amount: 1234, date: null });
  // Төсөлд холбогдсон мөр
  const inProject = seedTxn(u.id, { amount: 60000 });
  const pr = await j(await call('/api/projects', 'POST', { name: 'Дугтуй' }, bearer(u.tk)));
  assert.equal((await call(`/api/transactions/${inProject}/project`, 'PATCH', { projectId: pr.project.id }, bearer(u.tk))).status, 200);

  const b = await bucket(u.tk, M, DINING);
  const d = await drill(u.tk, M, DINING);
  assert.equal(b.total, 5000);
  assert.equal(d.rows.length, 1);
  assert.equal(netSum(d.rows), b.total);
  assert.equal(d.rows[0].amount, 5000);
  assert.equal(d.rows.some((r) => r.id === inProject), false, 'төслийн мөр ОРОХГҮЙ');
  // Орлогын хувин drill-down-д ОГТ БАЙХГҮЙ (зөвхөн зарлага)
  assert.equal((await drill(u.tk, M, 'Орлого')).rows.length, 0);
});

// ---------- ЗААГ 3: 'Ангилаагүй' псевдо-хувин ----------

test("★ 'Ангилаагүй' хувин — category NULL БА status='pending_review' хоёуланг агуулна", async () => {
  const u = newUser('pending');
  const nullCat = seedTxn(u.id, { amount: 1100, category: null, status: 'pending_review' });
  // ⚠️ Ангилалтай Ч pending_review мөр нь 'Ангилаагүй' хувинд л орно —
  //    тэр ангиллын drill-down-д ОРОХГҮЙ (эс бөгөөс нийлбэр зөрнө).
  const pendingWithCat = seedTxn(u.id, { amount: 2300, category: DINING, status: 'pending_review' });
  const classified = seedTxn(u.id, { amount: 500, category: DINING, status: 'classified' });

  const bu = await bucket(u.tk, M, UNCLASSIFIED);
  const du = await drill(u.tk, M, UNCLASSIFIED);
  assert.equal(du.rows.length, bu.count);
  assert.equal(netSum(du.rows), bu.total);
  assert.deepEqual(du.rows.map((r) => r.id).sort((a, b) => a - b), [nullCat, pendingWithCat]);

  const dd = await drill(u.tk, M, DINING);
  assert.deepEqual(dd.rows.map((r) => r.id), [classified], 'pending мөр ангилалдаа ОРОХГҮЙ');
  assert.equal(netSum(dd.rows), (await bucket(u.tk, M, DINING)).total);
});

// ---------- ЗААГ 4: per-user isolation ----------

test('★ per-user isolation — өөр хэрэглэгчийн мөр ХЭЗЭЭ Ч буцахгүй', async () => {
  const a = newUser('iso-a');
  const b = newUser('iso-b');
  const aId = seedTxn(a.id, { amount: 7777 });
  seedTxn(b.id, { amount: 123456 });

  const da = await drill(a.tk, M, DINING);
  assert.deepEqual(da.rows.map((r) => r.id), [aId]);
  assert.equal(da.total, 7777);

  const dbRes = await drill(b.tk, M, DINING);
  assert.equal(dbRes.rows.length, 1);
  assert.equal(dbRes.total, 123456);
  assert.equal(dbRes.rows.some((r) => r.id === aId), false, '★ хөршийн мөр нэвтэрсэн!');
});

// ---------- Талбарын гэрээ + валидаци ----------

test('мөр нь ЯГ заасан талбаруудыг буцаана (шинэ нь дээр: txn_date DESC, id DESC)', async () => {
  const u = newUser('fields');
  const older = seedTxn(u.id, { amount: 100, date: `${M}-01`, description: 'ЭХНИЙ' });
  const newer = seedTxn(u.id, {
    amount: 200, date: `${M}-28`, description: 'POS NOMIN', merchant_place: 'Номин',
  });
  // merchant_place/note нь insertTransaction-аар дамжихгүй байж болох тул API-аар тавина
  await call(`/api/transactions/${newer}/note`, 'PATCH', { merchantPlace: 'Номин', note: 'Хүнс' }, bearer(u.tk));

  const d = await drill(u.tk, M, DINING);
  assert.deepEqual(d.rows.map((r) => r.id), [newer, older], 'шинэ нь дээр');
  assert.deepEqual(Object.keys(d.rows[0]).sort(),
    ['amount', 'description', 'excluded_amount', 'id', 'merchant_place', 'note', 'txn_date'].sort());
  assert.equal(d.rows[0].merchant_place, 'Номин');
  assert.equal(d.rows[0].note, 'Хүнс');
  assert.equal(d.rows[0].txn_date, `${M}-28`);
  assert.equal(d.rows[0].excluded_amount, 0, 'хасалтгүй мөрийн excluded_amount нь 0 (null БИШ)');
});

test('валидаци: буруу month → 400, category дутуу → 400, танихгүй ангилал → хоосон (таамаглахгүй)', async () => {
  const u = newUser('valid');
  seedTxn(u.id, { amount: 10 });
  assert.equal((await call('/api/analytics/by-category/transactions?month=2026-13&category=X', 'GET', null, bearer(u.tk))).status, 400);
  assert.equal((await call('/api/analytics/by-category/transactions?month=2026-6&category=X', 'GET', null, bearer(u.tk))).status, 400);
  assert.equal((await call('/api/analytics/by-category/transactions?category=X', 'GET', null, bearer(u.tk))).status, 400);
  assert.equal((await call(`/api/analytics/by-category/transactions?month=${M}`, 'GET', null, bearer(u.tk))).status, 400);
  const unknown = await drill(u.tk, M, 'Байхгүй ангилал');
  assert.equal(unknown.status, 'ok');
  assert.deepEqual(unknown.rows, []);
  assert.deepEqual([unknown.total, unknown.count], [0, 0]);
});

test('auth шаардана — токенгүй бол 401', async () => {
  const r = await call(`/api/analytics/by-category/transactions?month=${M}&category=${encodeURIComponent(DINING)}`);
  assert.equal(r.status, 401);
});

test('гүйлгээгүй сар → хоосон, 200 (алдаа БИШ)', async () => {
  const u = newUser('empty');
  const d = await drill(u.tk, '2026-02', DINING);
  assert.equal(d.status, 'ok');
  assert.deepEqual(d.rows, []);
  assert.equal(d.total, 0);
});
