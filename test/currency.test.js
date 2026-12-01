// ============================================================
//  currency.test.js — config/currency.js (★ валютын модель)
//  Ажиллуулах:  node --test test/currency.test.js
//
//  Гол баталгаа: ханш ДУТУУ үед ХЭЗЭЭ Ч таамаглахгүй → `null` (§13.5).
//  Хуурамч 0 буцаах нь "0₮" гэж ХУДАЛ харагдана — тэр замыг түгжинэ.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCIES, CURRENCY_SYMBOL, DEFAULT_CURRENCY,
  isCurrency, symbolFor, rateFor, toMnt, fromMnt,
  normalizeSubscription, normalizeSubscriptions,
} from '../config/currency.js';

const RATES = { usdMnt: 3578, eurMnt: 4120 };

// ── Гэрээ ────────────────────────────────────────────────────────────────
test('CURRENCIES нь яг MNT/USD/EUR; тэмдэг бүр тодорхойлогдсон', () => {
  assert.deepEqual(CURRENCIES, ['MNT', 'USD', 'EUR']);
  assert.equal(DEFAULT_CURRENCY, 'MNT');
  for (const c of CURRENCIES) {
    assert.equal(typeof CURRENCY_SYMBOL[c], 'string');
    assert.ok(CURRENCY_SYMBOL[c].length > 0, `${c}-д тэмдэг алга`);
  }
  assert.deepEqual([symbolFor('MNT'), symbolFor('USD'), symbolFor('EUR')], ['₮', '$', '€']);
});

test('isCurrency: fail-closed — танихгүй/буруу төрөл бүгд false', () => {
  assert.equal(isCurrency('MNT'), true);
  assert.equal(isCurrency('GBP'), false);
  assert.equal(isCurrency('mnt'), false, 'том/жижиг үсэг ялгаатай');
  assert.equal(isCurrency(null), false);
  assert.equal(isCurrency(undefined), false);
  assert.equal(isCurrency(0), false);
  // prototype түлхүүр ч нэвтрэхгүй
  assert.equal(isCurrency('constructor'), false);
  // танихгүй валютад ч тэмдэг нь default (UI хоосон гаргахгүй)
  assert.equal(symbolFor('GBP'), '₮');
});

test('rateFor: MNT → 1 (ханш шаардахгүй); USD/EUR → тохирох талбар', () => {
  assert.equal(rateFor('MNT', null), 1);
  assert.equal(rateFor('MNT', undefined), 1);
  assert.equal(rateFor('USD', RATES), 3578);
  assert.equal(rateFor('EUR', RATES), 4120);
});

test('★ rateFor: ханш дутуу/0/сөрөг/буруу → null (ХЭЗЭЭ Ч таамаглахгүй)', () => {
  assert.equal(rateFor('USD', {}), null);
  assert.equal(rateFor('USD', null), null);
  assert.equal(rateFor('EUR', { eurMnt: 0 }), null);
  assert.equal(rateFor('EUR', { eurMnt: -5 }), null);
  assert.equal(rateFor('EUR', { eurMnt: 'дөрвөн мянга' }), null);
  assert.equal(rateFor('EUR', { eurMnt: null }), null);
  assert.equal(rateFor('GBP', RATES), null, 'танихгүй валют');
});

// ── toMnt ────────────────────────────────────────────────────────────────
test('toMnt: MNT бол дүнг ХӨНДӨХГҮЙ (ханшгүй ч ажиллана)', () => {
  assert.equal(toMnt(391000, 'MNT', RATES), 391000);
  assert.equal(toMnt(391000, 'MNT', null), 391000);
  assert.equal(toMnt(0, 'MNT', null), 0);
  assert.equal(toMnt(-100, 'MNT', null), -100, 'сөрөг дүн ч хэвээр');
  assert.equal(toMnt(1234.56, 'MNT', null), 1234.56, 'бөөрөнхийлөхгүй');
});

test('toMnt: USD/EUR нь ханшаар ҮРЖИНЭ, ₮ нь бүхэл болж бөөрөнхийлнө', () => {
  assert.equal(toMnt(20, 'USD', RATES), 71560);
  assert.equal(toMnt(3.99, 'USD', RATES), Math.round(3.99 * 3578));
  assert.equal(toMnt(100, 'EUR', RATES), 412000);
  assert.equal(toMnt(-100, 'EUR', RATES), -412000, 'тэмдэг хадгалагдана');
});

test('★ toMnt: ханш БАЙХГҮЙ бол null — 0 БИШ (хуурамч тоо гаргахгүй)', () => {
  assert.equal(toMnt(20, 'USD', {}), null);
  assert.equal(toMnt(20, 'USD', null), null);
  assert.equal(toMnt(20, 'USD', undefined), null);
  assert.equal(toMnt(100, 'EUR', { usdMnt: 3578 }), null, 'өөр валютын ханш тус болохгүй');
  assert.equal(toMnt(100, 'EUR', { eurMnt: 0 }), null);
});

test('★ toMnt: танихгүй валют / тоо биш дүн → null', () => {
  assert.equal(toMnt(20, 'GBP', RATES), null);
  assert.equal(toMnt(20, null, RATES), null);
  assert.equal(toMnt(null, 'MNT', RATES), null, 'Number(null)===0 урхи');
  assert.equal(toMnt(undefined, 'USD', RATES), null);
  assert.equal(toMnt('тавин', 'USD', RATES), null);
  assert.equal(toMnt(NaN, 'USD', RATES), null);
  assert.equal(toMnt(Infinity, 'USD', RATES), null);
});

// ── fromMnt ──────────────────────────────────────────────────────────────
test('fromMnt: MNT хөндөхгүй; USD/EUR нь ханшид ХУВААГДАНА (бөөрөнхийлөхгүй)', () => {
  assert.equal(fromMnt(391000, 'MNT', null), 391000);
  assert.equal(fromMnt(412000, 'EUR', RATES), 100);
  assert.equal(fromMnt(71560, 'USD', RATES), 20);
  assert.equal(fromMnt(4120 * 1.5, 'EUR', RATES), 1.5, 'бутархай хэвээр');
  assert.equal(fromMnt(-412000, 'EUR', RATES), -100, 'тэмдэг хадгалагдана');
});

test('★ fromMnt: ханш/валют/дүн дутуу → null', () => {
  assert.equal(fromMnt(412000, 'EUR', {}), null);
  assert.equal(fromMnt(412000, 'EUR', { eurMnt: 0 }), null);
  assert.equal(fromMnt(412000, 'GBP', RATES), null);
  assert.equal(fromMnt(null, 'EUR', RATES), null);
  assert.equal(fromMnt(undefined, 'MNT', RATES), null);
});

test('toMnt ↔ fromMnt round-trip (бөөрөнхийлөлтийн хүлцэлтэй)', () => {
  for (const [amount, cur] of [[20, 'USD'], [100, 'EUR'], [391000, 'MNT']]) {
    const mnt = toMnt(amount, cur, RATES);
    const back = fromMnt(mnt, cur, RATES);
    assert.ok(Math.abs(back - amount) < 1e-3, `${amount} ${cur} round-trip зөрсөн: ${back}`);
  }
});

// ── normalizeSubscription ────────────────────────────────────────────────
test('★ normalizeSubscription: ХУУЧИН {amountUsd} → {amount, currency:"USD"}', () => {
  assert.deepEqual(
    normalizeSubscription({ name: 'Netflix', day: 7, amountUsd: 3.99 }),
    { name: 'Netflix', day: 7, amount: 3.99, currency: 'USD' }
  );
});

test('normalizeSubscription: ШИНЭ хэлбэр хэвээр; currency дутуу бол MNT', () => {
  assert.deepEqual(
    normalizeSubscription({ name: 'Гэрээ', day: 1, amount: 50000, currency: 'MNT' }),
    { name: 'Гэрээ', day: 1, amount: 50000, currency: 'MNT' }
  );
  assert.deepEqual(
    normalizeSubscription({ name: 'Гэрээ', day: 1, amount: 50000 }),
    { name: 'Гэрээ', day: 1, amount: 50000, currency: 'MNT' }
  );
  assert.deepEqual(
    normalizeSubscription({ name: 'Spotify', day: 3, amount: 9.99, currency: 'EUR' }),
    { name: 'Spotify', day: 3, amount: 9.99, currency: 'EUR' }
  );
});

test('normalizeSubscription: ИДЕМПОТЕНТ (дахин дуудахад өөрчлөгдөхгүй)', () => {
  const once = normalizeSubscription({ name: 'Netflix', day: 7, amountUsd: 3.99 });
  assert.deepEqual(normalizeSubscription(once), once);
  assert.deepEqual(normalizeSubscription(normalizeSubscription(once)), once);
});

test('normalizeSubscription: танихгүй валют → MNT (fail-safe, таамаглахгүй)', () => {
  const s = normalizeSubscription({ name: 'X', day: 5, amount: 10, currency: 'GBP' });
  assert.equal(s.currency, 'MNT');
});

test('★ normalizeSubscription: дүн огт байхгүй бол 0 БИШ, null', () => {
  const s = normalizeSubscription({ name: 'X', day: 5 });
  assert.equal(s.amount, null);
  assert.equal(s.currency, 'MNT');
});

test('normalizeSubscription: object биш бол null', () => {
  assert.equal(normalizeSubscription(null), null);
  assert.equal(normalizeSubscription(undefined), null);
  assert.equal(normalizeSubscription('Netflix'), null);
  assert.equal(normalizeSubscription([]), null);
});

test('normalizeSubscriptions: холимог жагсаалт — буруу мөр хаягдана', () => {
  const out = normalizeSubscriptions([
    { name: 'Netflix', day: 7, amountUsd: 3.99 },
    { name: 'Түрээс', day: 1, amount: 900000, currency: 'MNT' },
    null,
    'хог',
  ]);
  assert.deepEqual(out, [
    { name: 'Netflix', day: 7, amount: 3.99, currency: 'USD' },
    { name: 'Түрээс', day: 1, amount: 900000, currency: 'MNT' },
  ]);
  assert.deepEqual(normalizeSubscriptions(null), []);
  assert.deepEqual(normalizeSubscriptions('хог'), []);
});
