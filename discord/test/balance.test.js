// ============================================================
//  discord/test/balance.test.js — embed дээрх ҮЛДЭГДЭЛ + доод хязгаар
//
//  Invariant-ууд (notify.js-ийн гэрээ):
//   1. account_balance NULL → «Үлдэгдэл» талбар ОГТ ГАРАХГҮЙ (bot үлдэгдлийг
//      ХЭЗЭЭ Ч тооцоолж/нөхөж бичихгүй — §13.5 «Хуурамч тоо гаргахгүй»).
//   2. Сэрэмжлүүлэг нь ЗӨВХӨН хязгаар хүчинтэй + доош оров + мөр нь owner-ийн
//      ХАМГИЙН СҮҮЛИЙН үлдэгдэлтэй мөр гэсэн ГУРВУУЛАА биелсэн үед.
//   3. Сүүлийн БИШ мөр → дүн нь гарна ч шошго нь «Үлдэгдэл (тухайн үед)»
//      (хуучин/backfill дүнг «одоогийн» гэж андуурахгүй), сэрэмжлүүлэггүй.
//   4. Хязгаар байхгүй/эвдэрсэн/тоо биш → сэрэмжлүүлэг ч, throw ч үгүй.
//   5. Засварын (PATCH → edit) embed нь эхний мэдэгдэлтэй ИЖИЛ үлдэгдэлтэй.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEmbed, balanceField } from '../notify.js';

const baseTx = {
  id: 42, amount: 37000, type: 'expense', category: 'Хүнсний зүйл',
  description: '0930 STOREBOM', txn_date: '2026-08-05', account_last4: '0930',
  status: 'classified', is_pos: 1, email_received_at: null,
};

/** Embed-ийн талбаруудыг нэрээр авах (байхгүй бол undefined). */
const fieldsOf = (tx, opts) => buildEmbed(tx, opts).toJSON().fields;
const fieldByPrefix = (tx, opts, prefix) =>
  fieldsOf(tx, opts).find((f) => f.name.startsWith(prefix));

// ---------- 1) Үлдэгдэл утгатай ----------

test('үлдэгдэл утгатай → «Үлдэгдэл» талбар зөв форматтайгаар гарна', () => {
  const f = fieldByPrefix({ ...baseTx, account_balance: 1234567.5 }, { isLatestBalance: true }, 'Үлдэгдэл');
  assert.ok(f, 'Үлдэгдэл талбар байх ёстой');
  assert.equal(f.name, 'Үлдэгдэл');
  // Дүнгийн мөртэй ИЖИЛ формат: мянгатын тусгаарлагч + ₮
  assert.equal(f.value, '1,234,567.5₮');
  assert.equal(f.inline, true);
});

test('үлдэгдэл нь Огноо/Төрөл/Данс эгнээний ДАРАА, Ангиллын ӨМНӨ байрлана', () => {
  const names = fieldsOf({ ...baseTx, account_balance: 500000 }, { isLatestBalance: true }).map((f) => f.name);
  assert.deepEqual(names, ['Огноо', 'Төрөл', 'Данс', 'Үлдэгдэл', 'Ангилал']);
});

test('үлдэгдэл 0 ч бодит утга — талбар гарна (0 нь «мэдэхгүй» ГЭСЭН ҮГ БИШ)', () => {
  const f = fieldByPrefix({ ...baseTx, account_balance: 0 }, { isLatestBalance: true }, 'Үлдэгдэл');
  assert.ok(f);
  assert.equal(f.value, '0₮');
});

// ---------- 2) Үлдэгдэл NULL ----------

test('account_balance NULL/байхгүй/тоо биш → Үлдэгдэл талбар ОГТ ГАРАХГҮЙ', () => {
  for (const bal of [null, undefined, '', 'тодорхойгүй', NaN, Infinity]) {
    const tx = { ...baseTx, account_balance: bal };
    assert.equal(balanceField(tx, { isLatestBalance: true, budgetFloor: 500000 }), null,
      `account_balance=${String(bal)} үед талбар байх ёсгүй`);
    const names = fieldsOf(tx, { isLatestBalance: true, budgetFloor: 500000 }).map((f) => f.name);
    assert.deepEqual(names, ['Огноо', 'Төрөл', 'Данс', 'Ангилал']);
  }
  // account_balance багана ОГТ байхгүй хуучин мөр (degrade)
  const { account_balance, ...noCol } = { ...baseTx, account_balance: null };
  assert.equal(balanceField(noCol, { isLatestBalance: true, budgetFloor: 500000 }), null);
});

// ---------- 3) Доод хязгаарын сэрэмжлүүлэг ----------

test('үлдэгдэл < хязгаар БА сүүлийн мөр → ⚠️ сэрэмжлүүлэг', () => {
  const f = fieldByPrefix(
    { ...baseTx, account_balance: 420000 },
    { budgetFloor: 500000, isLatestBalance: true },
    'Үлдэгдэл'
  );
  assert.equal(f.name, 'Үлдэгдэл');
  assert.equal(f.value, '⚠️ 420,000₮ — доод хязгаар (500,000₮)-аас доош');
});

test('үлдэгдэл ≥ хязгаар → сэрэмжлүүлэг ГАРАХГҮЙ (тэнцүү нь ч доош ОРООГҮЙ)', () => {
  for (const bal of [500000, 500001]) {
    const f = fieldByPrefix({ ...baseTx, account_balance: bal }, { budgetFloor: 500000, isLatestBalance: true }, 'Үлдэгдэл');
    assert.equal(f.name, 'Үлдэгдэл');
    assert.ok(!f.value.includes('⚠️'), `${bal} дээр сэрэмжлүүлэг байх ёсгүй`);
  }
});

test('★ үлдэгдэл < хязгаар ч мөр нь СҮҮЛИЙН БИШ → сэрэмжлүүлэггүй + түүхэн шошго', () => {
  const f = fieldByPrefix(
    { ...baseTx, account_balance: 420000 },
    { budgetFloor: 500000, isLatestBalance: false },
    'Үлдэгдэл'
  );
  assert.equal(f.name, 'Үлдэгдэл (тухайн үед)', 'түүхэн дүн гэдгийг шошго нь илэрхийлэх ёстой');
  assert.equal(f.value, '420,000₮');
  assert.ok(!f.value.includes('⚠️'), 'хуучин дүнгээр хуурамч сэрэмжлүүлэг гаргахгүй');
});

test('isLatestBalance өгөөгүй (хуучин дуудлага) → түүхэн шошго, сэрэмжлүүлэггүй', () => {
  const f = fieldByPrefix({ ...baseTx, account_balance: 420000 }, { budgetFloor: 500000 }, 'Үлдэгдэл');
  assert.equal(f.name, 'Үлдэгдэл (тухайн үед)');
  assert.ok(!f.value.includes('⚠️'));
  // opts ОГТ өгөөгүй үед ч унахгүй
  const f2 = fieldByPrefix({ ...baseTx, account_balance: 420000 }, undefined, 'Үлдэгдэл');
  assert.equal(f2.name, 'Үлдэгдэл (тухайн үед)');
});

test('хязгаар байхгүй/буруу (null/0/сөрөг/NaN/тоо биш) → сэрэмжлүүлэггүй, throw-гүй', () => {
  for (const floor of [null, undefined, 0, -1, NaN, Infinity, 'тавиагүй', {}, []]) {
    const f = fieldByPrefix({ ...baseTx, account_balance: 1 }, { budgetFloor: floor, isLatestBalance: true }, 'Үлдэгдэл');
    assert.equal(f.name, 'Үлдэгдэл', `budgetFloor=${String(floor)} дээр шошго хэвийн байх ёстой`);
    assert.ok(!f.value.includes('⚠️'), `budgetFloor=${String(floor)} дээр сэрэмжлүүлэг байх ёсгүй`);
  }
});

// ---------- 4) Pending мөр ба засварын урсгал ----------

test('pending_review мөрөнд ч үлдэгдэл/сэрэмжлүүлэг ижил дүрмээр гарна', () => {
  const pending = { ...baseTx, status: 'pending_review', category: null, account_balance: 420000 };
  const f = fieldByPrefix(pending, { budgetFloor: 500000, isLatestBalance: true }, 'Үлдэгдэл');
  assert.equal(f.value, '⚠️ 420,000₮ — доод хязгаар (500,000₮)-аас доош');
  // Ангилал нь pending хэвээр (үлдэгдэл нэмэгдсэн нь бусад талбарыг хөндөөгүй)
  const cat = fieldsOf(pending, { budgetFloor: 500000, isLatestBalance: true }).find((x) => x.name === 'Ангилал');
  assert.equal(cat.value, '❓ (ангилаагүй)');
});

test('★ засварын (edit) embed нь эхний мэдэгдэлтэй ЯГ ИЖИЛ үлдэгдэлтэй', () => {
  const opts = { budgetFloor: 500000, isLatestBalance: true };
  // Эхний пост: pending
  const posted = buildEmbed({ ...baseTx, status: 'pending_review', category: null, account_balance: 420000 }, opts).toJSON();
  // PATCH .../category-ийн дараа дахин бүтээсэн embed (ижил мөр, ангилал орсон)
  const edited = buildEmbed({ ...baseTx, status: 'classified', category: 'Тээвэр', account_balance: 420000 }, opts).toJSON();

  const balOf = (e) => e.fields.find((f) => f.name.startsWith('Үлдэгдэл'));
  assert.deepEqual(balOf(edited), balOf(posted), 'засварын дараа үлдэгдлийн талбар алдагдах/өөрчлөгдөх ЁСГҮЙ');
  // Ангилал нь л өөрчлөгдсөн байх ёстой
  assert.equal(edited.fields.find((f) => f.name === 'Ангилал').value, '✅ Тээвэр');
});

test('үлдэгдэлгүй мөрийн засвар ч талбар НЭМЭХГҮЙ (хоёр тал нийцтэй)', () => {
  const opts = { budgetFloor: 500000, isLatestBalance: true };
  const posted = buildEmbed({ ...baseTx, status: 'pending_review', category: null, account_balance: null }, opts).toJSON();
  const edited = buildEmbed({ ...baseTx, status: 'classified', category: 'Тээвэр', account_balance: null }, opts).toJSON();
  assert.equal(posted.fields.some((f) => f.name.startsWith('Үлдэгдэл')), false);
  assert.equal(edited.fields.some((f) => f.name.startsWith('Үлдэгдэл')), false);
});
