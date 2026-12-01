// ============================================================
//  currency.js — ★ Single source: сайтын ВАЛЮТЫН МОДЕЛЬ (дундын, цэвэр)
//
//  Систем ГУРВАН валют мэднэ: MNT (₮), USD ($), EUR (€). Дүн бүр ӨӨРИЙН ЭХ
//  валютаараа хадгалагдана (DB-д ч, тохиргоонд ч) — хөрвүүлэлт ЗӨВХӨН
//  харуулах/тооцоолох агшинд хийгдэнэ. Backend нь валют хооронд ХЭЗЭЭ Ч
//  хөрвүүлж хадгалдаггүй.
//
//  ⚠️ §13.5 — ХУУРАМЧ ТОО ГАРГАХГҮЙ. Шаардлагатай ханш (`rates.usdMnt` /
//     `rates.eurMnt`) байхгүй, 0 эсвэл буруу бол `toMnt`/`fromMnt` нь `null`
//     буцаана — ХЭЗЭЭ Ч таамаглахгүй, 0 ч гаргахгүй. Дуудагч тал `null` үед
//     "≈" мөрийг огт харуулахгүй байх ёстой.
//
//  ⚠️ §13.9 — хөрвүүлэлтийн арифметик ЗӨВХӨН ЭНД. Компонент/route/lib дотор
//     `amount * usdMnt` гэх мэт хатуу бичсэн үржүүлэл БИЧИХГҮЙ.
//
//  Модульд UI/Node-only хамаарал (fs, process.env, window) ОРОХГҮЙ — цэвэр
//  функц хэвээр (backend, listener, dashboard ГУРВУУЛАА импортолно).
// ============================================================

/** Систем дэмждэг валютууд. Эрэмбэ нь UI-ийн select-ийн дараалал. */
export const CURRENCIES = ['MNT', 'USD', 'EUR'];

/** Валютын тэмдэг. */
export const CURRENCY_SYMBOL = {
  MNT: '₮',
  USD: '$',
  EUR: '€',
};

/** Өгөгдмөл валют — шинэ бичлэг/мөр ҮРГЭЛЖ MNT-ээр эхэлнэ. */
export const DEFAULT_CURRENCY = 'MNT';

/**
 * Валют тус бүрийн ханшийн талбарын НЭР (тохиргоо ба `/api/fx-rates` хоёул
 * ижил нэр хэрэглэдэг: `usdMnt`, `eurMnt`). MNT-д ханш ХЭРЭГГҮЙ (1:1).
 */
const RATE_FIELD = { USD: 'usdMnt', EUR: 'eurMnt' };

/** Танигдах валют эсэх (fail-closed — танихгүй бол false). */
export function isCurrency(c) {
  return typeof c === 'string' && CURRENCIES.includes(c);
}

/** Валютын тэмдэг; танихгүй бол MNT-ийн тэмдэг (UI хоосон гаргахгүй). */
export function symbolFor(currency) {
  return CURRENCY_SYMBOL[currency] || CURRENCY_SYMBOL[DEFAULT_CURRENCY];
}

/**
 * Тухайн валютын MNT-руу хөрвүүлэх ханш.
 *   MNT → 1 (ханш шаардахгүй)
 *   USD/EUR → `rates.usdMnt` / `rates.eurMnt` (эерэг тоо байх ёстой)
 * Танихгүй валют, дутуу/буруу/0 ханш → `null` (§13.5).
 * @param {string} currency
 * @param {{usdMnt?:number, eurMnt?:number}|null|undefined} rates
 * @returns {number|null}
 */
export function rateFor(currency, rates) {
  if (!isCurrency(currency)) return null;
  if (currency === 'MNT') return 1;
  const field = RATE_FIELD[currency];
  if (!field || !rates || typeof rates !== 'object') return null;
  const r = Number(rates[field]);
  return Number.isFinite(r) && r > 0 ? r : null;
}

/** Хөрвүүлэхэд тохирох тоо эсэх (null/undefined/NaN → false). */
function finiteAmount(v) {
  if (v == null) return false; // Number(null)===0 тул ТОДОРХОЙ таслана
  const n = Number(v);
  return Number.isFinite(n);
}

/**
 * Дүнг MNT болгож хөрвүүлнэ.
 *   MNT бол дүнг ХӨНДӨХГҮЙ (бөөрөнхийлөлгүй) буцаана.
 *   USD/EUR нь ханшаар ҮРЖИНЭ, MNT нь бутархайгүй тул бүхэл болгож
 *   бөөрөнхийлөгдөнө (төсөв/хуваарилалтын дүн бүхэл байх гэрээтэй).
 * Ханш байхгүй / валют танихгүй / дүн тоо биш → `null` (ХЭЗЭЭ Ч таамаглахгүй).
 * @param {number|null|undefined} amount
 * @param {string} currency
 * @param {{usdMnt?:number, eurMnt?:number}|null|undefined} rates
 * @returns {number|null}
 */
export function toMnt(amount, currency, rates) {
  if (!finiteAmount(amount)) return null;
  const rate = rateFor(currency, rates);
  if (rate == null) return null;
  const a = Number(amount);
  if (currency === 'MNT') return a; // хөндөхгүй
  return Math.round(a * rate);
}

/**
 * MNT дүнг тухайн валют болгож хөрвүүлнэ (`toMnt`-ийн урвуу).
 *   MNT бол дүнг ХӨНДӨХГҮЙ буцаана.
 *   USD/EUR нь ханшид ХУВААГДАНА — бөөрөнхийлөхгүй (бутархай нь утгатай,
 *   форматлагч нь харуулах нарийвчлалыг шийднэ).
 * Ханш байхгүй / валют танихгүй / дүн тоо биш → `null`.
 * @returns {number|null}
 */
export function fromMnt(mnt, currency, rates) {
  if (!finiteAmount(mnt)) return null;
  const rate = rateFor(currency, rates);
  if (rate == null) return null;
  const a = Number(mnt);
  if (currency === 'MNT') return a; // хөндөхгүй
  return a / rate;
}

/**
 * ★ Захиалгын (subscription) мөрийг ШИНЭ хэлбэрт хөрвүүлнэ.
 *
 *   ХУУЧИН (legacy):  { name, day, amountUsd }
 *   ШИНЭ:             { name, day, amount, currency }
 *
 *  ⚠️ ХОЙШХИ НИЙЦТЭЙ БАЙДАЛ — DB ДАХИН БИЧИХГҮЙ. Хэрэглэгчийн `user_settings`
 *     дээр bulk UPDATE ХИЙГДЭХГҮЙ: хуучин хэлбэрийг УНШИХ үед эндээс
 *     хөрвүүлнэ. Шинэ хэлбэр нь хэрэглэгч дараагийн удаа Хадгалах дарахад
 *     өөрөө persist болно.
 *
 *  `amount` байвал ШИНЭ хэлбэр гэж үзнэ (currency дутуу бол MNT). Үгүй бол
 *  `amountUsd`-ийг USD гэж уншина. Хоёул байхгүй бол дүнг `0` болгохгүй —
 *  `amount: null` (хуурамч тоо гаргахгүй, дуудагч тал шийднэ).
 *
 * @param {{name?:string, day?:number, amount?:number, currency?:string, amountUsd?:number}} sub
 * @returns {{name:string, day:number, amount:number|null, currency:string}|null}
 */
export function normalizeSubscription(sub) {
  if (!sub || typeof sub !== 'object' || Array.isArray(sub)) return null;
  const name = sub.name == null ? '' : String(sub.name);
  const day = Number(sub.day);
  const base = { name, day: Number.isFinite(day) ? day : 1 };

  if (sub.amount !== undefined && sub.amount !== null) {
    const amount = Number(sub.amount);
    return {
      ...base,
      amount: Number.isFinite(amount) ? amount : null,
      currency: isCurrency(sub.currency) ? sub.currency : DEFAULT_CURRENCY,
    };
  }
  if (sub.amountUsd !== undefined && sub.amountUsd !== null) {
    const amount = Number(sub.amountUsd);
    return { ...base, amount: Number.isFinite(amount) ? amount : null, currency: 'USD' };
  }
  return { ...base, amount: null, currency: isCurrency(sub.currency) ? sub.currency : DEFAULT_CURRENCY };
}

/** Захиалгын жагсаалтыг бүхэлд нь normalize (хоосон/буруу мөр хаягдана). */
export function normalizeSubscriptions(list) {
  if (!Array.isArray(list)) return [];
  return list.map(normalizeSubscription).filter(Boolean);
}

export default {
  CURRENCIES, CURRENCY_SYMBOL, DEFAULT_CURRENCY,
  isCurrency, symbolFor, rateFor, toMnt, fromMnt,
  normalizeSubscription, normalizeSubscriptions,
};
