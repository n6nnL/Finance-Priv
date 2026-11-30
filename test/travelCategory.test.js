// ============================================================
//  test/travelCategory.test.js — «Аялал жуулчлал ✈️» ангиллын ГЭРЭЭ
//
//  Энэ ангиллын гол ОНЦЛОГ нь: **keyword дүрэм БАЙХГҮЙ**. Тиймээс энд
//  шалгах зүйлс нь «байгаа эсэх» төдийгүй «БАЙХГҮЙ эсэх» юм:
//    • CATEGORIES-ийн ТӨГСГӨЛД, тогтмол id `travel`, emoji ✈️, өөр hex,
//    • ЗӨВХӨН ЗАРЛАГА (applicability — орлогын picker-т ГАРАХГҮЙ),
//    • `CATEGORY_RULES`-д бичлэг ОГТ БАЙХГҮЙ → `matchByKeywords` нь
//      MIAT/AGODA/HOTEL г.м. аялалын мерчантад ТААРАХГҮЙ (→ pending_review),
//    • дэд ангилал БАЙХГҮЙ (хоосон массив = ХЭВИЙН төлөв),
//    • hex нь одоо байгаа БҮХ ангиллын hex-ээс ЯЛГААТАЙ.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, CATEGORY_META, CATEGORY_RULES, CATEGORY_APPLICABILITY,
  byId, idFor, isCategoryAllowedFor, categoriesFor, listCategoriesWithIdFor,
  matchByKeywords, subcategoriesFor, subcategoriesForCategory, subcategoryValid,
} from '../config/categories.js';

const TRAVEL = 'Аялал жуулчлал';

// ---------- Бүртгэл ----------

test('ТӨГСГӨЛД нэмэгдсэн, хуучин эрэмбэ ХӨДӨЛӨӨГҮЙ', () => {
  assert.equal(CATEGORIES.length, 13);
  assert.equal(CATEGORIES[12], TRAVEL);
  // Хуучин 12-ын эрэмбэ ЯГ хэвээр (payload нь id-ээр явдаг ч UI-ийн эрэмбэ
  // хэрэглэгчийн нүдэнд үсрэх ЁСГҮЙ)
  assert.deepEqual(CATEGORIES.slice(0, 12), [
    'Гадуур хооллолт', 'Хүнсний зүйл', 'Тээвэр', 'Орлого', 'Шилжүүлэг & гэр бүл',
    'Захиалга & сервис', 'Боловсрол', 'Чөлөөт цаг / зугаа цэнгэл',
    'Хувцас / гоо сайхан', 'Бусад', 'Эрүүл мэнд', 'Орон сууц & коммунал',
  ]);
});

test('metadata: id `travel` · emoji ✈️ · hex #702BA1', () => {
  assert.deepEqual(CATEGORY_META[TRAVEL], { id: 'travel', emoji: '✈️', hex: '#702BA1' });
  assert.equal(byId('travel'), TRAVEL);
  assert.equal(idFor(TRAVEL), 'travel');
});

test('★ id нь ТОГТМОЛ ГЭРЭЭНИЙ дүрмийг дагана (§13.12)', () => {
  const id = CATEGORY_META[TRAVEL].id;
  assert.match(id, /^[a-z]+$/, 'id нь богино жижиг ASCII байх ёстой');
  // ЦЭВЭР ТОО байж БОЛОХГҮЙ — хуучин индекс-payload-ыг ялгах чадварын үндэс
  assert.ok(Number.isNaN(Number(id)), 'id нь цэвэр тоо байж БОЛОХГҮЙ');
  // Хуучин id-г дахин ашиглаагүй (бүх id давхардалгүй)
  const ids = CATEGORIES.map((c) => CATEGORY_META[c].id);
  assert.equal(new Set(ids).size, ids.length);
  // Bot-ын payload-д багтана (Telegram 64 байт / Discord 100 тэмдэгт)
  const payload = `c|999999|${id}|0`;
  assert.ok(Buffer.byteLength(payload, 'utf8') <= 64, `payload ${payload} хэт урт`);
});

test('★ hex нь одоо байгаа БҮХ ангиллын hex-ээс ЯЛГААТАЙ', () => {
  const hexes = CATEGORIES.map((c) => CATEGORY_META[c].hex.toUpperCase());
  assert.equal(new Set(hexes).size, hexes.length, 'hex давхардсан байна');
  // Brand teal / cream дэвсгэртэй ч давхцахгүй
  for (const ui of ['#F4EEE4', '#1F7A6B', '#FFFDF9']) {
    assert.ok(!hexes.includes(ui), `${ui} нь UI-ийн өнгө — ангилалд хэрэглэгдэх ЁСГҮЙ`);
  }
});

// ---------- Applicability: ЗӨВХӨН ЗАРЛАГА ----------

test('ЗӨВХӨН ЗАРЛАГА — орлогын picker-т ГАРАХГҮЙ', () => {
  assert.deepEqual(CATEGORY_APPLICABILITY[TRAVEL], ['expense']);
  assert.equal(isCategoryAllowedFor(TRAVEL, 'expense'), true);
  assert.equal(isCategoryAllowedFor(TRAVEL, 'income'), false);

  assert.ok(categoriesFor('expense').includes(TRAVEL));
  assert.ok(!categoriesFor('income').includes(TRAVEL));
  // Орлогын жагсаалт ӨСӨХ ЁСГҮЙ
  assert.deepEqual(categoriesFor('income'), ['Орлого', 'Шилжүүлэг & гэр бүл', 'Бусад']);

  assert.ok(listCategoriesWithIdFor('expense').some((o) => o.id === 'travel'));
  assert.ok(!listCategoriesWithIdFor('income').some((o) => o.id === 'travel'));
});

// ---------- ★★★ KEYWORD БАЙХГҮЙ ★★★ ----------

test('★ CATEGORY_RULES-д бичлэг ОГТ БАЙХГҮЙ (зориуд)', () => {
  assert.ok(!CATEGORY_RULES.some((r) => r.category === TRAVEL),
    'Аялал жуулчлалд keyword дүрэм БИЧИГДЭХ ЁСГҮЙ — зөвхөн override-оор ангилагдана');
});

test('★ аялалын мерчант keyword-оор ТААРАХГҮЙ → pending_review', () => {
  // 16-тэмдэгтэд таслагдсан бодит хэлбэрүүд ч орсон
  const travelish = [
    '0930 MIAT', 'MIAT MONGOLIAN', 'HUNNU AIR', 'AERO MONGOLIA',
    'AGODA.COM', 'AGODA', 'AIRBNB * HM4XY', 'TRIP.COM',
    'UB HOTEL', 'ZOCHID BUUDAL', 'ЗОЧИД БУУДАЛ', 'RESORT ХАН',
    'УБТЗ КАСС', 'RAILWAY TICKET', 'АВТОВОКЗАЛ',
    'CHINGGIS KHAAN INT', 'AIRPORT TAX',
  ];
  for (const d of travelish) {
    assert.equal(matchByKeywords(d), null,
      `"${d}" keyword-оор ангилагдах ЁСГҮЙ (гараар/override-оор л)`);
  }
});

test('★ "Тээвэр"-ийн keyword ХЭВЭЭР — хот дотрын гүйлгээ ӨӨРЧЛӨГДӨӨГҮЙ', () => {
  // Аялал нэмэхэд «Тээвэр»-ээс ЮМ Ч устгаагүй (аудит: хот хоорондын keyword
  // байгаагүй) — тиймээс эдгээр зан төлөв 100% хэвээр.
  assert.equal(matchByKeywords('0930 TAXI SERVICE'), 'Тээвэр');
  assert.equal(matchByKeywords('SHELL PETROL'), 'Тээвэр');
  assert.equal(matchByKeywords('UBCAB'), 'Тээвэр');
  assert.equal(matchByKeywords('MAGNAI TRADE'), 'Тээвэр');
});

test('★ өргөн токены урхи: аялалын үг ХАРЬ мерчантыг хулгайлаагүй', () => {
  // Бодит production description-ууд — 'air' гэсэн дэд мөр дотор нуугдсан.
  // Эдгээр нь keyword дүрмээрээ (эсвэл null) хэвээр ангилагдах ЁСТОЙ.
  assert.equal(matchByKeywords('EB -HAIRTAI SHUU'), null);
  assert.equal(matchByKeywords('0930 ZAIRMBOM'), null);
  // «АВТО ЗАСВАР» нь АВТОВОКЗАЛ-тай ХОЛБООГҮЙ
  assert.equal(matchByKeywords('АВТО ЗАСВАР-ХХХ'), null);
});

// ---------- Дэд ангилал БАЙХГҮЙ ----------

test('дэд ангилал БАЙХГҮЙ — хоосон массив (ХЭВИЙН төлөв)', () => {
  assert.deepEqual(subcategoriesFor('travel'), []);
  assert.deepEqual(subcategoriesForCategory(TRAVEL), []);
  // subcategoryValid нь FAIL-CLOSED — ямар ч нэр хүчингүй
  assert.equal(subcategoryValid(TRAVEL, 'Онгоц'), false);
  assert.equal(subcategoryValid(TRAVEL, 'Такси'), false);
  assert.equal(subcategoryValid(TRAVEL, null), false);
});
