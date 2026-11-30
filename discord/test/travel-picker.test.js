// ============================================================
//  discord/test/travel-picker.test.js — «Аялал жуулчлал» нэмэгдсэний дараа
//  Discord-ийн ангилал сонгогч ПЛАТФОРМЫН ХЯЗГААРТ багтах эсэх
//
//  Discord-ийн ХАТУУ хязгаарууд:
//    • ActionRow-д дээд тал нь 5 товч
//    • Нэг мессежид дээд тал нь 5 ActionRow (нийт 25 товч)
//    • customId дээд тал нь 100 тэмдэгт
//    • StringSelectMenu-д дээд тал нь 25 option
//
//  ⚠️ Эгнээ таслах давталт нь ШҮҮСЭН жагсаалтын уртаар бичигдсэн байх ЁСТОЙ
//     (`CATEGORIES.length` БИШ) — §14-ийн «үлдсэн ганц анхаарах зүйл».
// ============================================================

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildButtonRows, buildComponentsFor } from '../notify.js';
import { parseId, categoryById } from '../categories.js';

const TRAVEL = 'Аялал жуулчлал';

test('ЗАРЛАГА: travel товч байна, эгнээ ≤5 / товч ≤25', () => {
  const tx = { id: 777, type: 'expense', is_pos: 0, status: 'pending_review', category: null };
  const comps = buildComponentsFor(tx);

  assert.ok(comps.length <= 5, `${comps.length} эгнээ — Discord дээд тал нь 5`);
  assert.equal(comps.length, 4, '12 зарлагын ангилал → 3 эгнээ + талбарын эгнээ');

  const total = comps.reduce((n, r) => n + r.components.length, 0);
  assert.ok(total <= 25, `${total} товч — Discord дээд тал нь 25`);
  assert.equal(total, 13, '12 ангиллын товч + 1 талбарын товч');

  // Эгнээ бүрд ≤5
  for (const r of comps) assert.ok(r.components.length <= 5 && r.components.length > 0);
});

test('★ travel товчны ШОШГО ба customId-ийн ТОГТМОЛ id зөв', () => {
  const rows = buildButtonRows(777, false, 'expense');
  const btns = rows.flatMap((r) => r.components.map((c) => c.toJSON()));

  const btn = btns.find((b) => b.label === TRAVEL);
  assert.ok(btn, 'аялалын товч байх ёстой');
  assert.ok(btn.custom_id.length <= 100, `customId ${btn.custom_id.length} тэмдэгт — хязгаар 100`);

  const p = parseId(btn.custom_id);
  assert.equal(p.catId, 'travel', 'customId-д ТОГТМОЛ id кодлогдох ёстой (индекс БИШ)');
  assert.equal(categoryById(p.catId), TRAVEL, 'задаргаа нь ижил ангилал буцаах ёстой');
});

test('ОРЛОГО: travel товч ГАРАХГҮЙ, layout өөрчлөгдөөгүй', () => {
  const tx = { id: 778, type: 'income', is_pos: 0, status: 'pending_review', category: null };
  const comps = buildComponentsFor(tx);
  assert.ok(comps.length <= 5);
  const labels = comps.flatMap((r) => r.components.map((c) => c.toJSON().label));
  assert.ok(!labels.includes(TRAVEL), 'аялал ОРЛОГЫН мөрөнд гарах ЁСГҮЙ');
});

test('POS / POS биш — талбарын товчны ШОШГО ӨӨРЧЛӨГДӨӨГҮЙ', () => {
  // transactionActions.js-ээс гардаг тул ангиллын тооноос ХАМААРАХГҮЙ.
  const pos = buildComponentsFor({ id: 1, type: 'expense', is_pos: 1, status: 'pending_review', category: null });
  const nonPos = buildComponentsFor({ id: 2, type: 'expense', is_pos: 0, status: 'pending_review', category: null });
  const last = (c) => c[c.length - 1].components[0].toJSON().label;
  assert.match(last(pos), /Газрын нэр/);
  assert.match(last(nonPos), /Шалтгаан/);

  // Classified мөрийн засварын эгнээ ч ижил
  const cls = buildComponentsFor({ id: 3, type: 'expense', is_pos: 1, status: 'classified', category: TRAVEL });
  assert.equal(cls.length, 1);
  const clsLabels = cls[0].components.map((c) => c.toJSON().label);
  assert.deepEqual(clsLabels, ['✏️ Ангилал засах', '📝 Газрын нэр засах']);
});
