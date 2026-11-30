// ============================================================
//  telegram/travel-picker.test.js — «Аялал жуулчлал» нэмэгдсэний дараа
//  Telegram-ийн inline keyboard уншигдахуйц БА хязгаарт багтах эсэх
//
//  Telegram-ийн ХАТУУ хязгаар: `callback_data` ≤ **64 БАЙТ** (UTF-8).
//  Уншигдах байдлын дүрэм (бидний): эгнээнд ≤5 товч, утсан дээр эгнээ хэт
//  олон болохгүй (талбарын эгнээтэй хамт ≤5), хоосон эгнээ БАЙХГҮЙ.
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCategoryKeyboard, keyboardFor } from './notify.js';
import { parseId, categoryById } from './categories.js';

const TRAVEL = 'Аялал жуулчлал';
const kbOf = (x) => x.reply_markup.inline_keyboard;

test('ЗАРЛАГА: travel товч байна, эгнээнд ≤5, хоосон эгнээгүй', () => {
  const tx = { id: 777, type: 'expense', is_pos: 0, status: 'pending_review', category: null };
  const rows = kbOf(keyboardFor(tx));

  assert.equal(rows.length, 4, '12 ангилал → 3 эгнээ + талбарын эгнээ');
  for (const r of rows) {
    assert.ok(r.length > 0, 'хоосон эгнээ БАЙХ ЁСГҮЙ');
    assert.ok(r.length <= 5, `эгнээнд ${r.length} товч — уншигдахуйц биш`);
  }
  const btns = rows.flat();
  assert.equal(btns.length, 13, '12 ангиллын товч + 1 талбарын товч');
  assert.ok(btns.some((b) => b.text === TRAVEL));
});

test('★ БҮХ товчны callback_data ≤ 64 БАЙТ (travel-ийг оруулаад)', () => {
  // Хамгийн том боломжит txnId дээр ч шалгана (id өсөхөд payload урт болно)
  for (const txnId of [1, 999999, 2147483647]) {
    const btns = kbOf(buildCategoryKeyboard(txnId, true, 'c', 'expense'));
    for (const b of btns.flat()) {
      const n = Buffer.byteLength(b.callback_data, 'utf8');
      assert.ok(n <= 64, `"${b.text}" (id=${txnId}) → ${n} байт, хязгаар 64`);
    }
  }
});

test('★ travel-ийн callback_data-д ТОГТМОЛ id кодлогдсон', () => {
  const btns = kbOf(buildCategoryKeyboard(777, false, 'c', 'expense')).flat();
  const btn = btns.find((b) => b.text === TRAVEL);
  assert.ok(btn, 'аялалын товч байх ёстой');
  const p = parseId(btn.callback_data);
  assert.equal(p.catId, 'travel');
  assert.equal(categoryById(p.catId), TRAVEL);
});

test('ОРЛОГО: travel товч ГАРАХГҮЙ', () => {
  const rows = kbOf(keyboardFor({ id: 778, type: 'income', is_pos: 0, status: 'pending_review', category: null }));
  assert.ok(!rows.flat().some((b) => b.text === TRAVEL), 'аялал ОРЛОГЫН мөрөнд гарах ЁСГҮЙ');
});

test('classified мөрийн засварын keyboard — POS/POS биш шошго ӨӨРЧЛӨГДӨӨГҮЙ', () => {
  const pos = kbOf(keyboardFor({ id: 1, type: 'expense', is_pos: 1, status: 'classified', category: TRAVEL }));
  assert.deepEqual(pos.map((r) => r.map((b) => b.text)),
    [['✏️ Ангилал засах'], ['📝 Газрын нэр засах']]);

  const nonPos = kbOf(keyboardFor({ id: 2, type: 'expense', is_pos: 0, status: 'classified', category: TRAVEL }));
  assert.deepEqual(nonPos.map((r) => r.map((b) => b.text)),
    [['✏️ Ангилал засах'], ['📝 Шалтгаан засах']]);
});
