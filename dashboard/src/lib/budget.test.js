// ============================================================
//  lib/budget.test.js — цэвэр функцийн тест (node --test)
//  Ажиллуулах:  node --test dashboard/src/lib/budget.test.js
//  paydayFor (weekend ухралт), getCycle, isWithinCycle, захиалга/ханш.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  paydayFor, getCycle, isWithinCycle, isWeekend, ymd,
  cycleSubscriptions, subscriptionMarkers, incomeMarker,
} from './budget.js';
import { toMnt } from '../../../config/currency.js';

test('paydayFor: ажлын өдөр бол яг тэр өдөр (2026-06, 15 = Даваа)', () => {
  const d = paydayFor(2026, 5, 15);
  assert.equal(ymd(d), '2026-06-15');
});

test('paydayFor: Бямба-payday сар (2026-08, 15 = Бямба) → Баасан 14 руу ухарна', () => {
  const d = paydayFor(2026, 7, 15); // 8-р сар
  assert.equal(ymd(d), '2026-08-14');
  assert.ok(!isWeekend(d), 'payday амралтын өдөр байж болохгүй');
});

test('paydayFor: Ням-payday сар (2026-02, 15 = Ням) → Баасан 13 руу ухарна', () => {
  const d = paydayFor(2026, 1, 15); // 2-р сар
  assert.equal(ymd(d), '2026-02-13');
});

test('paydayFor: ямар ч 2026 сард payday амралтын өдөр БИШ ба <= 15', () => {
  for (let m = 0; m < 12; m++) {
    const d = paydayFor(2026, m, 15);
    assert.ok(!isWeekend(d), `${m + 1}-р сар payday амралтын өдөр дээр буусан`);
    assert.ok(d.getDate() <= 15 && d.getDate() >= 13, `${m + 1}-р сар payday хэт ухарсан`);
  }
});

test('paydayFor: тохируулсан paydayDay (10) хүндэтгэгдэнэ', () => {
  const d = paydayFor(2026, 5, 10); // 2026-06-10 = Лхагва
  assert.equal(ymd(d), '2026-06-10');
});

test('paydayFor: guard — хязгаараас гадуур paydayDay-г 1–28 болгож хавчина', () => {
  assert.equal(paydayFor(2026, 5, 99).getDate() <= 28, true);
  assert.equal(ymd(paydayFor(2026, 5, 0)), ymd(paydayFor(2026, 5, 15))); // 0 → default 15
});

test('getCycle: payday → дараа сарын payday, start < end', () => {
  const { start, end } = getCycle(2026, 5, 15); // 6-р сар
  assert.equal(ymd(start), '2026-06-15');
  assert.equal(ymd(end), '2026-07-15'); // 7/15 = Лхагва (ажлын өдөр)
  assert.ok(start.getTime() < end.getTime());
});

test('getCycle: 12-р сар → дараа оны 1-р сар руу шилжинэ', () => {
  const { start, end } = getCycle(2026, 11, 15);
  assert.equal(start.getFullYear(), 2026);
  assert.equal(end.getFullYear(), 2027);
});

test('isWithinCycle: start багтана (inclusive), end багтахгүй (exclusive)', () => {
  const { start, end } = getCycle(2026, 5, 15);
  assert.equal(isWithinCycle(start, start, end), true);
  assert.equal(isWithinCycle(end, start, end), false);
  assert.equal(isWithinCycle('2026-06-25', start, end), true);
});

test('toMnt: USD→MNT ханшаар хөрвүүлнэ (тойм) — хөрвүүлэлт config/currency.js-д', () => {
  assert.equal(toMnt(20, 'USD', { usdMnt: 3578 }), 71560);
  assert.equal(toMnt(3.99, 'USD', { usdMnt: 3578 }), Math.round(3.99 * 3578));
});

test('incomeMarker: цалин null үед amountMnt null (хуурамч тоо үгүй)', () => {
  const mk = incomeMarker(2026, 5, { paydayDay: 15, salaryAmount: null });
  assert.equal(mk.amountMnt, null);
  assert.equal(mk.type, 'income');
  const mk2 = incomeMarker(2026, 5, { paydayDay: 15, salaryAmount: 3000000 });
  assert.equal(mk2.amountMnt, 3000000);
});

test('subscriptionMarkers/cycleSubscriptions: тохиргооны subs-аас (hardcode үгүй)', () => {
  const settings = {
    paydayDay: 15, usdMnt: 3578,
    subscriptions: [
      { name: 'Netflix', day: 7, amount: 3.99, currency: 'USD' },
      { name: 'Claude', day: 25, amount: 20, currency: 'USD' },
    ],
  };
  const marks = subscriptionMarkers(2026, 5, settings);
  assert.equal(marks.length, 2);
  assert.equal(marks[0].title, 'Netflix');
  assert.equal(marks[0].amountMnt, toMnt(3.99, 'USD', settings));

  // Цикл 6/15 → 7/15: Claude (6/25) багтана, Netflix (7/7) багтана, дараагийн Netflix (6/7) багтахгүй
  const cycle = getCycle(2026, 5, 15);
  const subs = cycleSubscriptions(cycle, settings);
  const titles = subs.map((s) => s.title);
  assert.ok(titles.includes('Claude'));
  assert.ok(subs.every((s) => isWithinCycle(s.date, cycle.start, cycle.end)));
});

// ── ★ ЯМАР Ч ВАЛЮТЫН захиалга (валютын модель) ───────────────────────────

test('★ MNT захиалга: 1:1 тоологдоно (ханшаас ҮЛ ХАМААРНА)', () => {
  const settings = { paydayDay: 15, subscriptions: [{ name: 'Түрээс', day: 1, amount: 900000, currency: 'MNT' }] };
  const [mk] = subscriptionMarkers(2026, 5, settings);
  assert.equal(mk.currency, 'MNT');
  assert.equal(mk.amount, 900000, 'эх валютын дүн хэвээр');
  assert.equal(mk.amountMnt, 900000, 'MNT нь хөрвүүлэгдэхгүй');

  // Ханш ОГТ байхгүй тохиргоонд ч MNT захиалга бүрэн ажиллана
  const noRates = { paydayDay: 15, subscriptions: settings.subscriptions };
  assert.equal(subscriptionMarkers(2026, 5, noRates)[0].amountMnt, 900000);
});

test('★ EUR захиалга: eurMnt-ийг хэрэглэнэ (usdMnt-ийг БИШ)', () => {
  const settings = {
    paydayDay: 15, usdMnt: 3578, eurMnt: 4120,
    subscriptions: [{ name: 'Hetzner', day: 5, amount: 10, currency: 'EUR' }],
  };
  const [mk] = subscriptionMarkers(2026, 5, settings);
  assert.equal(mk.currency, 'EUR');
  assert.equal(mk.amount, 10);
  assert.equal(mk.amountMnt, 41200, 'eurMnt-ээр бодогдох ёстой');
  assert.notEqual(mk.amountMnt, toMnt(10, 'USD', settings));
});

test('★ ХУУЧИН {amountUsd} захиалга marker болоход USD гэж уншигдана', () => {
  const settings = { paydayDay: 15, usdMnt: 3578, subscriptions: [{ name: 'Netflix', day: 7, amountUsd: 3.99 }] };
  const [mk] = subscriptionMarkers(2026, 5, settings);
  assert.equal(mk.currency, 'USD');
  assert.equal(mk.amount, 3.99);
  assert.equal(mk.amountMnt, toMnt(3.99, 'USD', settings));
});

test('★ Ханш дутуу бол amountMnt нь null — ХУУРАМЧ 0 БИШ (§13.5)', () => {
  // usdMnt тохируулаагүй тохиргоо: өмнө нь Math.round(x * 0) = 0 гэсэн ХУДАЛ
  // дүн гардаг байсан (захиалга "үнэгүй" юм шиг харагдана).
  const settings = { paydayDay: 15, subscriptions: [{ name: 'Claude', day: 25, amount: 20, currency: 'USD' }] };
  const [mk] = subscriptionMarkers(2026, 5, settings);
  assert.equal(mk.amountMnt, null);
  assert.notEqual(mk.amountMnt, 0);
  assert.equal(mk.amount, 20, 'эх валютын дүн ҮРГЭЛЖ хэвээр (харуулах боломжтой)');

  // 0 ханш ч мөн адил
  const zero = { paydayDay: 15, usdMnt: 0, subscriptions: settings.subscriptions };
  assert.equal(subscriptionMarkers(2026, 5, zero)[0].amountMnt, null);
});

test('cycleSubscriptions: холимог валютын захиалгууд зэрэг ажиллана', () => {
  const settings = {
    paydayDay: 15, usdMnt: 3578, eurMnt: 4120,
    subscriptions: [
      { name: 'Түрээс', day: 20, amount: 900000, currency: 'MNT' },
      { name: 'Claude', day: 25, amount: 20, currency: 'USD' },
      { name: 'Hetzner', day: 22, amount: 10, currency: 'EUR' },
      { name: 'Netflix', day: 24, amountUsd: 3.99 }, // хуучин хэлбэр
    ],
  };
  const cycle = getCycle(2026, 5, 15); // 6/15 → 7/15
  const subs = cycleSubscriptions(cycle, settings);
  const byName = Object.fromEntries(subs.map((s) => [s.title, s]));
  assert.equal(byName['Түрээс'].amountMnt, 900000);
  assert.equal(byName['Claude'].amountMnt, 71560);
  assert.equal(byName['Hetzner'].amountMnt, 41200);
  assert.equal(byName['Netflix'].currency, 'USD');
  assert.equal(byName['Netflix'].amountMnt, toMnt(3.99, 'USD', settings));
  // Нийт нь гараар бодсонтой таарна (хатуу бичсэн дүн БАЙХГҮЙ)
  const total = subs.reduce((s, r) => s + (r.amountMnt ?? 0), 0);
  assert.equal(total, 900000 + 71560 + 41200 + toMnt(3.99, 'USD', settings));
});
