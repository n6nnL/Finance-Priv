// ============================================================
//  test/projects.test.js — ТӨСӨЛ ("дугтуй", миграц 020)
//
//  ★ ЗААГ 1 (ХАМГИЙН ЧУХАЛ — "ҮЛДЭГДЭЛ АРИУН"): төсөлд харьяалагдсан гүйлгээ нь
//    САРЫН УРСГАЛААС (summary/monthly/by-category/budget-status) БҮРЭН гарна, ГЭВЧ
//    /balance ба /balance-history-д ЯГ ТАГ ХЭВЭЭР үлдэнэ. Доорх тестүүд холбохоос
//    ӨМНӨХ/ДАРААХ хариуг `deepEqual`-аар харьцуулж түгжинэ (partial-exclusion.test.js
//    -ийн ЯГ ТЭР загвар).
//  ★ ЗААГ 2: ТӨСӨЛ нь АНГИЛАЛ БИШ — холбоход `category`/`subcategory`/
//    `manually_edited` АЛЬ Ч ХӨНДӨГДӨХГҮЙ (ортогональ хэмжүүр).
//  ★ ЗААГ 3: P&L нь БҮТЭН `amount`-аар (excluded_amount-ыг үл тооно) бөгөөд
//    ВАЛЮТ ТУС БҮРЭЭР — MNT ба EUR ХЭЗЭЭ Ч нэг тоонд нийлэхгүй.
//  ★ ЗААГ 4: төсөл устгахад гүйлгээ УСТАХГҮЙ — салгагдаж сарын урсгалд БУЦНА.
// ============================================================

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../db.js';
import { createApp } from '../app.js';
import { hashPasswordSync } from '../auth/passwordHash.js';
import { createJwt } from '../auth/jwt.js';

const API_KEY = 'projects-test-key';
const JWT_SECRET = 'projects-test-jwt';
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
/** Шинэ хэрэглэгч + түүний токен (тест бүр тусгаарлагдсан). */
function newUser(tag) {
  const id = db.createUser(`${tag}@t.st`, hashPasswordSync('pw'), 'user').id;
  return { id, tk: jwt.signAccess(db.getUserById(id)) };
}
function seedTxn(userId, over = {}) {
  const { id } = db.insertTransaction({
    userId, messageId: `<pr${++mid}>`, amount: 1000, currency: 'MNT',
    date: '2026-06-10', type: 'expense', description: 'X',
    category: 'Гадуур хооллолт', status: 'classified', balance: null, ...over,
  });
  return id;
}
/** Төсөл үүсгэх (HTTP — route-ийн замыг ч хамтад нь шалгана). */
async function mkProject(tk, over = {}) {
  const r = await call('/api/projects', 'POST', { name: 'Аялал', ...over }, bearer(tk));
  const body = await j(r);
  assert.equal(r.status, 201, `төсөл үүсэхгүй: ${r.status} ${JSON.stringify(body)}`);
  return body.project;
}
const attach = (tk, txnId, projectId) =>
  call(`/api/transactions/${txnId}/project`, 'PATCH', { projectId }, bearer(tk));

// ===================== 1) МИГРАЦ 020 =====================

test('020: projects хүснэгт + transactions.project_id багана нэмэгдсэн', () => {
  const cols = db._raw.prepare('PRAGMA table_info(projects)').all();
  const byName = new Map(cols.map((c) => [c.name, c]));
  for (const c of ['id', 'user_id', 'name', 'status', 'planned_expense_mnt',
    'planned_income_mnt', 'start_date', 'end_date', 'note', 'created_at']) {
    assert.ok(byName.has(c), `projects.${c} багана байх ёстой`);
  }
  // planned_* нь nullable (төлөвлөөгүй = null, ХУУРАМЧ 0 БИШ)
  assert.equal(byName.get('planned_expense_mnt').notnull, 0);
  assert.equal(byName.get('planned_income_mnt').notnull, 0);

  const tcols = db._raw.prepare('PRAGMA table_info(transactions)').all();
  const pid = tcols.find((c) => c.name === 'project_id');
  assert.ok(pid, 'transactions.project_id байх ёстой');
  assert.equal(pid.notnull, 0, 'project_id nullable байх ёстой');
  assert.equal(pid.dflt_value, null, 'project_id DEFAULT NULL байх ёстой');
});

test('020: индексүүд үүссэн (user_id, project_id)', () => {
  const names = db._raw.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map((r) => r.name);
  assert.ok(names.includes('idx_projects_user'));
  assert.ok(names.includes('idx_txn_project'));
});

test('★ 020: BACKFILL ХИЙГДЭЭГҮЙ — хуучин мөр бүр project_id IS NULL', () => {
  const u = newUser('nobackfill');
  const id = seedTxn(u.id);
  assert.equal(db.getById(u.id, id).project_id, null);
  const n = db._raw.prepare('SELECT COUNT(*) c FROM transactions WHERE project_id IS NOT NULL').get().c;
  assert.equal(n, 0, 'миграц ямар ч мөрийг төсөлд хамааруулах ЁСГҮЙ');
});

test('020: migrate() идемпотент — дахин дуудахад алдаагүй', () => {
  db.migrate();
  db.migrate();
  assert.ok(db._raw.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projects'").get());
});

// ===================== 2) ТӨСЛИЙН CRUD =====================

test('POST /api/projects — үүсгэх; status DEFAULT planning; planned null хэвээр', async () => {
  const u = newUser('crud1');
  const p = await mkProject(u.tk, { name: 'Солонгос аялал' });
  assert.equal(p.name, 'Солонгос аялал');
  assert.equal(p.status, 'planning');
  assert.equal(p.plannedExpenseMnt, null, 'төлөвлөөгүй бол null — 0 гэж таамаглахгүй');
  assert.equal(p.plannedIncomeMnt, null);
  assert.equal(p.txnCount, 0);
  assert.deepEqual(p.actual, { currency: 'MNT', expense: 0, income: 0, net: 0 });
  assert.deepEqual(p.actualByCurrency, []);
});

test('POST /api/projects — zod .strict(): танихгүй талбар 400', async () => {
  const u = newUser('crud2');
  const r = await call('/api/projects', 'POST', { name: 'X', category: 'Тээвэр' }, bearer(u.tk));
  assert.equal(r.status, 400, 'category нь төслийн талбар БИШ — татгалзах ёстой');
});

test('POST /api/projects — буруу status / нэргүй / огнооны дараалал → 400', async () => {
  const u = newUser('crud3');
  assert.equal((await call('/api/projects', 'POST', { name: 'X', status: 'done' }, bearer(u.tk))).status, 400);
  assert.equal((await call('/api/projects', 'POST', { name: '  ' }, bearer(u.tk))).status, 400);
  const bad = await call('/api/projects', 'POST',
    { name: 'X', startDate: '2026-08-20', endDate: '2026-08-01' }, bearer(u.tk));
  assert.equal(bad.status, 400);
});

test('GET /api/projects — жагсаалт; PATCH — засах; DELETE — устгах', async () => {
  const u = newUser('crud4');
  const p = await mkProject(u.tk, { name: 'Хурим', plannedExpenseMnt: 5000000 });

  const list = await j(await call('/api/projects', 'GET', null, bearer(u.tk)));
  assert.equal(list.status, 'ok');
  assert.equal(list.data.length, 1);
  assert.equal(list.data[0].plannedExpenseMnt, 5000000);

  const patched = await j(await call(`/api/projects/${p.id}`, 'PATCH',
    { status: 'active', plannedIncomeMnt: 2000000, note: 'бэлэг' }, bearer(u.tk)));
  assert.equal(patched.project.status, 'active');
  assert.equal(patched.project.plannedIncomeMnt, 2000000);
  assert.equal(patched.project.note, 'бэлэг');
  assert.equal(patched.project.name, 'Хурим', 'өгөөгүй талбар ХӨНДӨГДӨХГҮЙ');
  assert.equal(patched.project.plannedExpenseMnt, 5000000);

  assert.equal((await call(`/api/projects/${p.id}`, 'PATCH', {}, bearer(u.tk))).status, 400);
  assert.equal((await call(`/api/projects/${p.id}`, 'DELETE', null, bearer(u.tk))).status, 200);
  assert.equal((await call(`/api/projects/${p.id}`, 'GET', null, bearer(u.tk))).status, 404);
  assert.equal((await call(`/api/projects/${p.id}`, 'DELETE', null, bearer(u.tk))).status, 404);
});

test('★ Tenant isolation — өөр хэрэглэгчийн төсөл харагдахгүй, засагдахгүй', async () => {
  const a = newUser('iso-a');
  const b = newUser('iso-b');
  const p = await mkProject(a.tk, { name: 'А-гийн аялал' });

  const bList = await j(await call('/api/projects', 'GET', null, bearer(b.tk)));
  assert.equal(bList.data.length, 0);
  assert.equal((await call(`/api/projects/${p.id}`, 'GET', null, bearer(b.tk))).status, 404);
  assert.equal((await call(`/api/projects/${p.id}`, 'PATCH', { name: 'хулгай' }, bearer(b.tk))).status, 404);
  assert.equal((await call(`/api/projects/${p.id}`, 'DELETE', null, bearer(b.tk))).status, 404);
  // А-гийнх хэвээр
  assert.equal((await j(await call(`/api/projects/${p.id}`, 'GET', null, bearer(a.tk)))).project.name, 'А-гийн аялал');
});

// ===================== 3) P&L МАТЕМАТИК =====================

test('P&L: net = орлого − зарлага (type-аар, БҮТЭН amount)', async () => {
  const u = newUser('pnl1');
  const p = await mkProject(u.tk, { name: 'Аялал', plannedExpenseMnt: 3000000 });
  const e1 = seedTxn(u.id, { amount: 1200000, category: 'Тээвэр' });
  const e2 = seedTxn(u.id, { amount: 300000, category: 'Гадуур хооллолт' });
  const i1 = seedTxn(u.id, { amount: 200000, type: 'income', category: 'Орлого' });
  for (const id of [e1, e2, i1]) assert.equal((await attach(u.tk, id, p.id)).status, 200);

  const got = (await j(await call(`/api/projects/${p.id}`, 'GET', null, bearer(u.tk)))).project;
  assert.equal(got.actual.expense, 1500000);
  assert.equal(got.actual.income, 200000);
  assert.equal(got.actual.net, -1300000);
  assert.equal(got.txnCount, 3);
  assert.equal(got.transactions.length, 3);
  // Төлөвлөсөн ↔ бодит нь ЗЭРЭГЦЭН гарна (UI Planned vs Actual)
  assert.equal(got.plannedExpenseMnt, 3000000);

  // Жагсаалтын P&L нь дэлгэрэнгүйтэй ИЖИЛ (нэг л эх сурвалж)
  const fromList = (await j(await call('/api/projects', 'GET', null, bearer(u.tk)))).data
    .find((x) => x.id === p.id);
  assert.deepEqual(fromList.actual, got.actual);
  assert.equal(fromList.txnCount, 3);
});

test('★ P&L: ВАЛЮТ ТУС БҮРЭЭР — MNT ба EUR ХЭЗЭЭ Ч нийлэхгүй', async () => {
  const u = newUser('pnl-cur');
  const p = await mkProject(u.tk, { name: 'Европ' });
  const mnt = seedTxn(u.id, { amount: 500000, currency: 'MNT' });
  const eur = seedTxn(u.id, { amount: 300, currency: 'EUR' });
  const eurIn = seedTxn(u.id, { amount: 50, currency: 'EUR', type: 'income', category: 'Орлого' });
  for (const id of [mnt, eur, eurIn]) await attach(u.tk, id, p.id);

  const got = (await j(await call(`/api/projects/${p.id}`, 'GET', null, bearer(u.tk)))).project;
  // Толгойн дүн = ЗӨВХӨН MNT (300 EUR нь 500,000₮ дээр нэмэгдэх ЁСГҮЙ)
  assert.deepEqual(got.actual, { currency: 'MNT', expense: 500000, income: 0, net: -500000 });
  assert.equal(got.actualByCurrency[0].currency, 'MNT', 'MNT эхэнд (headline)');
  const e = got.actualByCurrency.find((c) => c.currency === 'EUR');
  assert.deepEqual(e, { currency: 'EUR', expense: 300, income: 50, net: -250, count: 2 });
  assert.equal(got.txnCount, 3);
});

test('★ P&L нь excluded_amount-ыг ҮЛ ТООНО (БҮТЭН amount) — төсөл мөнгийг бодитоор зарцуулсан', async () => {
  const u = newUser('pnl-excl');
  const p = await mkProject(u.tk, { name: 'Цайллага' });
  const id = seedTxn(u.id, { amount: 90000, category: 'Гадуур хооллолт' });
  await call(`/api/transactions/${id}/exclusion`, 'PATCH', { excludedAmount: 55000 }, bearer(u.tk));
  await attach(u.tk, id, p.id);

  const got = (await j(await call(`/api/projects/${p.id}`, 'GET', null, bearer(u.tk)))).project;
  assert.equal(got.actual.expense, 90000, 'цэвэр 35,000 БИШ — төслийн зардал бүтэн дүн');
});

// ===================== 4) ★★ ГОЛ REGRESSION ХОС =====================

test('★★ (1) Төслийн гүйлгээ САРЫН УРСГАЛААС бүрэн гарна (summary/monthly/by-category/budget-status)', async () => {
  const u = newUser('flow-out');
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  // Ердийн (үлдэх) + төслийн (гарах) гүйлгээ — зарлага БА орлого хоёулаа
  const normal = seedTxn(u.id, { amount: 4000, category: 'Тээвэр', date: today });
  const trip = seedTxn(u.id, { amount: 600000, category: 'Тээвэр', date: today });
  const tripIncome = seedTxn(u.id, { amount: 250000, type: 'income', category: 'Орлого', date: today });

  const q = `?from=${month}-01&to=${month}-31`;
  const beforeSum = await j(await call(`/api/summary${q}`, 'GET', null, bearer(u.tk)));
  assert.equal(beforeSum.totalExpense, 604000);
  assert.equal(beforeSum.totalIncome, 250000);
  const beforeStatus = await j(await call('/api/budget-status?cycle=current', 'GET', null, bearer(u.tk)));
  assert.equal(beforeStatus.byCategory.find((c) => c.category === 'Тээвэр').spent, 604000);
  assert.equal(beforeStatus.actualIncome, 250000);

  const p = await mkProject(u.tk, { name: 'Аялал', status: 'active' });
  await attach(u.tk, trip, p.id);
  await attach(u.tk, tripIncome, p.id);

  // (a) /summary — нийт БА ангиллын задаргаа хоёулаа
  const sum = await j(await call(`/api/summary${q}`, 'GET', null, bearer(u.tk)));
  assert.equal(sum.totalExpense, 4000, 'төслийн 600k сарын зарлагад тоологдох ЁСГҮЙ');
  assert.equal(sum.totalIncome, 0, 'төслийн орлого ч сарын урсгалд ОРОХГҮЙ (шийдвэр #8)');
  assert.equal(sum.count, 1);
  assert.equal(sum.byCategory.find((c) => c.category === 'Тээвэр').total, 4000);

  // (b) /monthly
  const monthly = await j(await call('/api/monthly?months=12', 'GET', null, bearer(u.tk)));
  const row = monthly.data.find((m) => m.month === month);
  assert.equal(row.expense, 4000);
  assert.equal(row.income, 0);
  assert.equal(row.count, 1);

  // (c) /analytics/by-category
  const bc = await j(await call(`/api/analytics/by-category?month=${month}`, 'GET', null, bearer(u.tk)));
  assert.equal(bc.totalExpense, 4000);
  assert.equal(bc.totalIncome, 0);
  assert.equal(bc.byCategory.find((c) => c.category === 'Тээвэр').total, 4000);

  // (d) /budget-status (getCycleSpend) — зарлага БА орлого
  const status = await j(await call('/api/budget-status?cycle=current', 'GET', null, bearer(u.tk)));
  assert.equal(status.byCategory.find((c) => c.category === 'Тээвэр').spent, 4000,
    'Тээврийн төсөв аялалын 600k-аар хөөрөгдөх ЁСГҮЙ');
  assert.equal(status.totalSpend, 4000);
  assert.equal(status.actualIncome, 0);

  // Ердийн гүйлгээ хэвээр (дээрх 4000 нотолж байна)
  assert.ok(normal);
});

test('★★ (2) ЯГ ТЭР гүйлгээ /balance ба /balance-history-д ӨӨРЧЛӨГДӨӨГҮЙ (deepEqual)', async () => {
  const u = newUser('balance-sacred');
  // Anchor (account_balance) — сүүлийн өдөр дээр
  seedTxn(u.id, { amount: 4000, category: 'Тээвэр', date: '2026-06-03', balance: 1500000 });
  const trip = seedTxn(u.id, { amount: 600000, category: 'Тээвэр', date: '2026-06-05', balance: 900000 });
  const tripIncome = seedTxn(u.id, { amount: 250000, type: 'income', category: 'Орлого',
    date: '2026-06-07', balance: 1150000 });

  const HIST = '/api/balance-history?from=2026-06-01&to=2026-06-10';
  const balBefore = await j(await call('/api/balance', 'GET', null, bearer(u.tk)));
  const histBefore = await j(await call(HIST, 'GET', null, bearer(u.tk)));
  assert.equal(balBefore.balance, 1150000);
  assert.equal(histBefore.available, true);

  const p = await mkProject(u.tk, { name: 'Аялал', status: 'active' });
  await attach(u.tk, trip, p.id);
  await attach(u.tk, tripIncome, p.id);

  const balAfter = await j(await call('/api/balance', 'GET', null, bearer(u.tk)));
  const histAfter = await j(await call(HIST, 'GET', null, bearer(u.tk)));

  // ★ БАЙТ ТУТМАА ИЖИЛ — үлдэгдлийн ертөнц төслийн тухай МЭДЭХ ЁСГҮЙ
  assert.deepEqual(balAfter, balBefore, '/balance төслөөс болж ӨӨРЧЛӨГДӨХ ЁСГҮЙ');
  assert.deepEqual(histAfter, histBefore, '/balance-history төслөөс болж ӨӨРЧЛӨГДӨХ ЁСГҮЙ');

  // Өдрийн задаргаанд (drill-down) төслийн гүйлгээ ХЭВЭЭР харагдана
  const day5 = histAfter.series.find((pt) => pt.date === '2026-06-05');
  assert.ok(day5.transactions.some((t) => t.id === trip),
    'төслийн гүйлгээ balance-history-ийн өдрийн жагсаалтад хэвээр байх ёстой');
});

test('★ Төслийн гүйлгээ transactions ЖАГСААЛТААС алга болохгүй (салгах боломж үлдэнэ)', async () => {
  const u = newUser('still-listed');
  const p = await mkProject(u.tk, { name: 'Аялал' });
  const id = seedTxn(u.id, { amount: 700 });
  await attach(u.tk, id, p.id);
  const list = await j(await call('/api/transactions', 'GET', null, bearer(u.tk)));
  const found = list.data.find((t) => t.id === id);
  assert.ok(found, 'Бүртгэл хүснэгтээс алга болвол хэрэглэгч САЛГАХ БОЛОМЖГҮЙ болно');
  assert.equal(found.project_id, p.id);
  assert.equal(found.amount, 700, 'жагсаалтад БҮТЭН дүн хэвээр');
});

// ===================== 5) PATCH /transactions/:id/project =====================

test('PATCH /:id/project — холбох, салгах (projectId: null)', async () => {
  const u = newUser('attach1');
  const p = await mkProject(u.tk, { name: 'Аялал' });
  const id = seedTxn(u.id, { amount: 9000 });

  const on = await j(await attach(u.tk, id, p.id));
  assert.equal(on.status, 'ok');
  assert.equal(on.projectId, p.id);
  assert.equal(db.getById(u.id, id).project_id, p.id);

  const off = await j(await attach(u.tk, id, null));
  assert.equal(off.projectId, null);
  assert.equal(db.getById(u.id, id).project_id, null);
});

test('★ Төсөлд холбоход ангилал/дэд ангилал/manually_edited ХӨНДӨГДӨХГҮЙ (ортогональ)', async () => {
  const u = newUser('orthogonal');
  const p = await mkProject(u.tk, { name: 'Аялал' });
  const id = seedTxn(u.id, { amount: 9000, category: 'Тээвэр' });
  const before = db.getById(u.id, id);
  assert.equal(before.manually_edited, 0);

  await attach(u.tk, id, p.id);
  const afterRow = db.getById(u.id, id);
  assert.equal(afterRow.category, 'Тээвэр', 'ангилал ХЭВЭЭР');
  assert.equal(afterRow.subcategory, before.subcategory);
  assert.equal(afterRow.manually_edited, 0,
    'төсөлд холбох нь ангиллын засвар БИШ — pipeline-ээс хамгаалах ЁСГҮЙ');
  assert.equal(afterRow.status, before.status);
  assert.equal(afterRow.excluded_amount, before.excluded_amount);
});

test('PATCH /:id/project — validation: projectId дутуу / буруу төрөл / байхгүй гүйлгээ', async () => {
  const u = newUser('attach-val');
  const id = seedTxn(u.id);
  assert.equal((await call(`/api/transactions/${id}/project`, 'PATCH', {}, bearer(u.tk))).status, 400);
  assert.equal((await call(`/api/transactions/${id}/project`, 'PATCH', { projectId: 'x' }, bearer(u.tk))).status, 400);
  assert.equal((await call(`/api/transactions/${id}/project`, 'PATCH', { projectId: 0 }, bearer(u.tk))).status, 400);
  assert.equal((await call('/api/transactions/99999/project', 'PATCH', { projectId: null }, bearer(u.tk))).status, 404);
  // Байхгүй төсөл → 400
  assert.equal((await call(`/api/transactions/${id}/project`, 'PATCH', { projectId: 99999 }, bearer(u.tk))).status, 400);
});

test('★ Өөр хэрэглэгчийн төсөл рүү гүйлгээ холбох БОЛОМЖГҮЙ (хоёр талын шалгалт)', async () => {
  const a = newUser('cross-a');
  const b = newUser('cross-b');
  const pB = await mkProject(b.tk, { name: 'Б-гийн төсөл' });
  const txA = seedTxn(a.id, { amount: 5000 });

  // А нь Б-гийн төсөл рүү холбож ЧАДАХГҮЙ
  assert.equal((await attach(a.tk, txA, pB.id)).status, 400);
  assert.equal(db.getById(a.id, txA).project_id, null);
  // Б нь А-гийн гүйлгээг ч хөндөж ЧАДАХГҮЙ (404 — түүний хувьд байхгүй мөр)
  assert.equal((await attach(b.tk, txA, pB.id)).status, 404);
  assert.equal(db.getById(a.id, txA).project_id, null);
});

// ===================== 6) УСТГАХ = САЛГАХ (гүйлгээ УСТАХГҮЙ) =====================

test('★★ DELETE /projects/:id — гүйлгээ УСТАХГҮЙ, салгагдаж САРЫН УРСГАЛД БУЦНА', async () => {
  const u = newUser('del-detach');
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const q = `?from=${month}-01&to=${month}-31`;
  const id = seedTxn(u.id, { amount: 120000, category: 'Тээвэр', date: today });
  const p = await mkProject(u.tk, { name: 'Аялал' });
  await attach(u.tk, id, p.id);
  assert.equal((await j(await call(`/api/summary${q}`, 'GET', null, bearer(u.tk)))).totalExpense, 0);

  const del = await j(await call(`/api/projects/${p.id}`, 'DELETE', null, bearer(u.tk)));
  assert.equal(del.status, 'ok');
  assert.equal(del.detached, 1, 'салгасан гүйлгээний тоо буцаана');

  // Гүйлгээ АМЬД — зөвхөн холбоос тасарсан
  const row = db.getById(u.id, id);
  assert.ok(row, 'гүйлгээ ХЭЗЭЭ Ч устах ЁСГҮЙ');
  assert.equal(row.project_id, null);
  assert.equal(row.amount, 120000);
  // Сарын урсгалд БУЦАЖ орсон
  assert.equal((await j(await call(`/api/summary${q}`, 'GET', null, bearer(u.tk)))).totalExpense, 120000);
});
