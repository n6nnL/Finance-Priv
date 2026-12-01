// ============================================================
//  test/golomt.test.js — parseGolomt-ийн unit test
//  Ажиллуулах:  node --test
//
//  Fixture-ууд нь Голомт банкны "Easy Info гүйлгээний мэдээлэл" имэйлийн
//  бодит label-value форматыг загварчилсан. parseGolomt нь simpleParser-ийн
//  үр дүн ({ html, text, subject, messageId }) -г ШУУД авдаг.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGolomt, detectIsPos } from '../src/parsers/golomt.js';

// ---------- Олон загварын тест (reparse-д шаардлагатай) ----------

test('EASYINFO: огноо labelгүй дангаар мөрөнд (хуучин загвар)', () => {
  const t = [
    'ЗАРЛАГЫН ГҮЙЛГЭЭ',
    'Гүйлгээний дүн:',
    '-5,550.00MNT',
    '2022-12-04',
    'Дансны дугаар: 116*****50 Гүйлгээний утга: 0930 STOREBOM Үлдэгдэл: 18,380.00MNT',
  ].join('\n');
  const tx = parseGolomt({ messageId: '<e1>', text: t, html: false });
  assert.equal(tx.amount, 5550);
  assert.equal(tx.type, 'expense');
  assert.equal(tx.date, '2022-12-04'); // labelгүй ч fallback-аар олно
  assert.equal(tx.accountLast4, '50');
  assert.equal(tx.description, '0930 STOREBOM');
  assert.equal(tx.isPos, true); // BOM-оор төгссөн → POS
});

test('VERBOSE: "Гүйлгээ хийгдсэн огноо" + олон мөрт бүтэц (орлого)', () => {
  const t = [
    'ЭРХЭМ ХАРИЛЦАГЧ ТАНД ЭНЭ ӨДРИЙН МЭНД ХҮРГЭЕ.',
    'Таны дансанд орлогын гүйлгээ хийгдлээ.',
    'Гүйлгээ хийгдсэн огноо',
    '2022-11-01',
    'Дансны дугаар',
    '116*****50',
    'Гүйлгээний дүн',
    '210,000.00',
    'Гүйлгээний утга',
    'AMJILT ACADEMY t',
    'Үлдэгдэл',
    '210,000.00',
  ].join('\n');
  const tx = parseGolomt({ messageId: '<v1>', text: t, html: false });
  assert.equal(tx.amount, 210000);
  assert.equal(tx.type, 'income');
  assert.equal(tx.date, '2022-11-01');
  assert.equal(tx.accountLast4, '50');
  assert.equal(tx.description, 'AMJILT ACADEMY t');
  assert.equal(tx.isPos, false);
});

test('CARD: "Картын дугаар" + налуу зураастай огноо (Огноо:2026/01/16)', () => {
  const t = [
    'Эрхэм харилцагч ТӨГӨЛДӨР БАТСАЙХАН таны картнаас ЗАРЛАГА гарлаа.',
    'Картын дугаар:****0930',
    'Гүйлгээний дүн: 50,720.00MNT',
    'Огноо:2026/01/16 22:12:35',
  ].join('\n');
  const tx = parseGolomt({ messageId: '<c1>', text: t, html: false });
  assert.equal(tx.amount, 50720);
  assert.equal(tx.type, 'expense');
  assert.equal(tx.date, '2026-01-16'); // YYYY/MM/DD → ISO
  assert.equal(tx.accountLast4, '0930');
});

test('detectIsPos: BOM төгсгөл → true, бусад → false', () => {
  assert.equal(detectIsPos('0930 STOREBOM'), true);
  assert.equal(detectIsPos('0930 ARD BBOM'), true);
  assert.equal(detectIsPos('SocialPay гүйлгэ'), false);
  assert.equal(detectIsPos('HER-БАТСАЙХАН ТӨ'), false);
  assert.equal(detectIsPos(null), false);
  assert.equal(detectIsPos('BOMBAY RESTAURANT'), false); // BOMB... → boundary биш
});

// ---------- Үндсэн (EASYINFO labelтэй) тестүүд ----------

// --- Зарлагын гүйлгээ (plain text) ---
const expenseText = [
  'ЗАРЛАГЫН ГҮЙЛГЭЭ',
  'Гүйлгээний дүн: -14,412.34MNT',
  'Гүйлгээний огноо: 2026-06-07',
  'Дансны дугаар: 116*****50',
  'Гүйлгээний утга: 2266 NetflMCI',
  'Үлдэгдэл: 17,499.92 MNT',
].join('\n');

test('зарлагын plain text → amount эерэг, type expense', () => {
  const tx = parseGolomt({
    messageId: '<golomt-1@golomtbank.com>',
    subject: 'Easy Info',
    text: expenseText,
    html: false,
  });
  assert.equal(tx.amount, 14412.34);
  assert.equal(tx.type, 'expense');
  assert.equal(tx.currency, 'MNT');
  assert.equal(tx.date, '2026-06-07');
  assert.equal(tx.description, '2266 NetflMCI');
  assert.equal(tx.accountLast4, '50');
  assert.equal(tx.accountMasked, '116*****50');
  assert.equal(tx.balance, 17499.92);
  assert.equal(tx.messageId, '<golomt-1@golomtbank.com>');
});

test('бодит формат: нэг мөрөнд 3 label холилдсон ч зөв салгана', () => {
  // Голомтын бодит имэйл: Дансны дугаар + Гүйлгээний утга + Үлдэгдэл нэг мөрөнд,
  // мөн "Гүйлгээний дүн:" label, дүн нь дараагийн мөрөнд.
  const realText = [
    'ЗАРЛАГЫН ГҮЙЛГЭЭ',
    'Гүйлгээний дүн:',
    '-14,412.34MNT',
    'Гүйлгээний огноо: 2026-06-07',
    'Дансны дугаар: 116*****50 Гүйлгээний утга: 2266 NetflMCI Үлдэгдэл: 17,499.92 MNT',
  ].join('\n');
  const tx = parseGolomt({ messageId: '<real>', text: realText, html: false });
  assert.equal(tx.amount, 14412.34);
  assert.equal(tx.type, 'expense');
  assert.equal(tx.date, '2026-06-07');
  assert.equal(tx.accountLast4, '50');
  assert.equal(tx.description, '2266 NetflMCI'); // "Үлдэгдэл..." холилдоогүй
  assert.equal(tx.balance, 17499.92);
});

test('орлогын plain text → type income (- тэмдэггүй, зарлаг үггүй)', () => {
  const incomeText = [
    'ОРЛОГЫН ГҮЙЛГЭЭ',
    'Гүйлгээний дүн: 50,000.00MNT',
    'Гүйлгээний огноо: 2026-06-08',
    'Дансны дугаар: 116*****50',
    'Гүйлгээний утга: Цалин',
    'Үлдэгдэл: 67,499.92 MNT',
  ].join('\n');
  const tx = parseGolomt({ messageId: '<g2>', text: incomeText, html: false });
  assert.equal(tx.amount, 50000);
  assert.equal(tx.type, 'income');
  assert.equal(tx.description, 'Цалин');
});

test('HTML хүснэгтээс label→value уншина', () => {
  const html = `
    <html><body>
      <h2>ЗАРЛАГЫН ГҮЙЛГЭЭ</h2>
      <table>
        <tr><td>Гүйлгээний дүн</td><td>-14,412.34MNT</td></tr>
        <tr><td>Гүйлгээний огноо</td><td>2026-06-07</td></tr>
        <tr><td>Дансны дугаар</td><td>116*****50</td></tr>
        <tr><td>Гүйлгээний утга</td><td>2266 NetflMCI</td></tr>
        <tr><td>Үлдэгдэл</td><td>17,499.92 MNT</td></tr>
      </table>
    </body></html>`;
  const tx = parseGolomt({ messageId: '<g3>', subject: 'Easy Info', html });
  assert.equal(tx.amount, 14412.34);
  assert.equal(tx.type, 'expense');
  assert.equal(tx.date, '2026-06-07');
  assert.equal(tx.description, '2266 NetflMCI');
  assert.equal(tx.accountLast4, '50');
});

// Регрессийн fixture — 2026-07-07-нд бодит incident-д ашигласан жинхэнэ имэйлийн
// бичиглэл (id=1065). Тухайн үед balance NULL гарсан шалтгаан нь parser БИШ
// (listener процесс хуучин код ажиллуулж байсан) байсан ч цаашид энэ яг форматыг
// хамгаалахын тулд тогтмол fixture болгов.
test('бодит incident-ийн имэйл (2026-07-07, орлого HER-БАТСАЙХАН ТӨ) → balance зөв задарна', () => {
  const t = [
    'ОРЛОГЫН ГҮЙЛГЭЭ',
    'Гүйлгээний дүн:',
    '+9,500.00 MNT',
    'Гүйлгээний огноо: 2026-07-07',
    'Дансны дугаар: 116*****50 Гүйлгээний утга: HER-БАТСАЙХАН ТӨ Үлдэгдэл: 12,301.98 MNT',
  ].join('\n');
  const tx = parseGolomt({ messageId: '<incident-20260707@golomtbank.com>', text: t, html: false });
  assert.equal(tx.amount, 9500);
  assert.equal(tx.type, 'income');
  assert.equal(tx.date, '2026-07-07');
  assert.equal(tx.accountLast4, '50');
  assert.equal(tx.description, 'HER-БАТСАЙХАН ТӨ');
  assert.equal(tx.balance, 12301.98);
});

test('гүйлгээ биш имэйл → amount null (index.js parse_failed гэж үзнэ)', () => {
  const tx = parseGolomt({
    messageId: '<g4>',
    subject: 'Сурталчилгаа',
    text: 'Сайн байна уу. Энэ бол ямар ч дүнгүй мэдээллийн имэйл.',
    html: false,
  });
  assert.equal(tx.amount, null);
});

test('хоосон имэйл → amount null', () => {
  const tx = parseGolomt({ messageId: '<g5>', text: '', html: false });
  assert.equal(tx.amount, null);
});

test('Үлдэгдэл талбар байхгүй ч бусад талбар зөв бол throw хийхгүй, balance null', () => {
  const t = [
    'ЗАРЛАГЫН ГҮЙЛГЭЭ',
    'Гүйлгээний дүн: -3,000.00MNT',
    'Гүйлгээний огноо: 2026-06-09',
    'Дансны дугаар: 116*****50',
    'Гүйлгээний утга: TEST NO BALANCE',
  ].join('\n');
  assert.doesNotThrow(() => {
    const tx = parseGolomt({ messageId: '<nobal>', text: t, html: false });
    assert.equal(tx.amount, 3000);
    assert.equal(tx.type, 'expense');
    assert.equal(tx.balance, null);
  });
});

// ============================================================
//  ЗАГВАРЫН GUARD (templateOk) — 2026-11-30
//
//  Шалтгаан: alert@golomtbank.com-ээс ирсэн СУРТАЛЧИЛГААНЫ и-мэйл («сугалаат
//  аян») нь parser дээр хиймэл «орлого» болж, Discord-д +1,000,001₮ гэж
//  мэдэгдэж байсан (production: id 1129/1227/1287/1374). parseGolomt одоо
//  `templateOk` буцаана — index.js түүнийг `skipped` болгож push хийхгүй.
// ============================================================

// Сугалаат аяны и-мэйлийн бүтцийг хуулбарласан fixture: «дүн» гэсэн тоо,
// текст дотор огноо-төст токен, гэхдээ утга/данс/үлдэгдэл БАЙХГҮЙ.
const promoText = [
  '“ХАДГАЛАМЖТАЙ АЯЛАЛ” сугалаат аян',
  'Эрхэм харилцагч, 2026-04-01-ээс эхлэн хадгаламж нээсэн харилцагчдын дунд',
  'сугалаа тохиолдоно.',
  'Нийт дүн 1,000,001₮ хүртэл шагнал',
].join('\n');

test('GUARD: сурталчилгааны и-мэйл → templateOk false (дүн/огноо «олдсон» ч)', () => {
  const tx = parseGolomt({
    messageId: '<promo-1795753936788@prod-alert-new-app4>',
    subject: '“ХАДГАЛАМЖТАЙ АЯЛАЛ” сугалаат аян',
    text: promoText,
    html: false,
  });
  // Parser нь дүн/огноог үнэхээр «олдог» — тиймээс amount-ийн шалгалт хүрэлцэхгүй
  assert.equal(tx.amount, 1000001);
  assert.equal(tx.date, '2026-04-01');
  // ...гэхдээ гурван маркер нь хоосон тул загвар нь гүйлгээний БИШ
  assert.equal(tx.description, null);
  assert.equal(tx.accountLast4, null);
  assert.equal(tx.balance, null);
  assert.equal(tx.templateOk, false);
});

test('GUARD: дохио байхгүй бол ОРЛОГО гэж БҮҮ тооц (өгөгдмөл expense)', () => {
  const tx = parseGolomt({ messageId: '<promo2>', text: promoText, html: false });
  assert.equal(tx.type, 'expense'); // өмнө нь `else type = 'income'` байсан
  assert.notEqual(tx.type, 'income');
});

test('GUARD: 5 жинхэнэ загвар бүгд templateOk true (false positive байхгүй)', () => {
  // EASYINFO — утга + данс + үлдэгдэл
  const easy = parseGolomt({ messageId: '<t1>', text: expenseText, html: false });
  assert.equal(easy.templateOk, true);

  // VERBOSE — олон мөрт
  const verbose = parseGolomt({
    messageId: '<t2>',
    text: [
      'Таны дансанд орлогын гүйлгээ хийгдлээ.',
      'Гүйлгээ хийгдсэн огноо',
      '2022-11-01',
      'Дансны дугаар',
      '116*****50',
      'Гүйлгээний дүн',
      '210,000.00',
    ].join('\n'),
    html: false,
  });
  assert.equal(verbose.templateOk, true);

  // CARD — Картын дугаар
  const card = parseGolomt({
    messageId: '<t3>',
    text: ['Картнаас ЗАРЛАГА гарлаа.', 'Картын дугаар:****0930', 'Гүйлгээний дүн: 50,720.00MNT'].join('\n'),
    html: false,
  });
  assert.equal(card.templateOk, true);

  // FIRSTTXN — утга ч, үлдэгдэл ч, label-тай данс ч БАЙХГҮЙ (production id=802).
  // Зөвхөн маскнаас сүүлийн орон олддог — guard-ыг нэвтэрч ЁСТОЙ.
  const first = parseGolomt({
    messageId: '<t4>',
    text: ['****0047 картын анхны гүйлгээ', 'Гүйлгээний дүн: 5,000.00MNT'].join('\n'),
    html: false,
  });
  assert.equal(first.accountLast4, '0047');
  assert.equal(first.templateOk, true);

  // OTHER — интернэт банк (Дүн/Огноо/Утга)
  const other = parseGolomt({
    messageId: '<t5>',
    text: ['Дүн: 25,000.00', 'Огноо: 2026-11-20', 'Утга: ШИЛЖҮҮЛЭГ'].join('\n'),
    html: false,
  });
  assert.equal(other.description, 'ШИЛЖҮҮЛЭГ');
  assert.equal(other.templateOk, true);
});
