// ============================================================
//  lib/debt.js — Өр төлбөрийн цэвэр логик (React-гүй, тестлэгдэх)
//
//  Хүн бүрийн, ВАЛЮТ ТУС БҮРИЙН цэвэр үлдэгдлийн бүх тооцоо ЭНД.
//  Компонент дотор өрийн арифметик бичихгүй (budget.js-ийн загвар).
//
//  ⚠️ MNT ба EUR-ийг ХЭЗЭЭ Ч нэг тоонд нийлүүлж цэвэршүүлэхгүй — хүн танд
//  50,000₮ өртэй бөгөөд та түүнд 20 EUR өртэй байж болно, эдгээр нь ӨӨР
//  өр. Хөрвүүлэлт зөвхөн ХАРУУЛАХ (display) үед, амьд ханшаар, тусад нь.
//  Ханш байхгүй бол хөрвүүлэлт хийхгүй (null) — хуурамч тоо ХЭЗЭЭ Ч гаргахгүй.
//
//  ⚠️ Хөрвүүлэлтийн арифметик нь config/currency.js-д (★ single source, §13.9) —
//  энд `amount * rate` хатуу бичигдэхгүй.
// ============================================================

import { toMnt } from '../../../config/currency.js';

/** Нээлттэй бичлэгийн тэмдэгтэй дүн: i_lent → эерэг (тэр өртэй), i_borrowed → сөрөг. */
export function signedAmount(entry) {
  const amt = Number(entry?.amount) || 0;
  return entry?.direction === 'i_lent' ? amt : -amt;
}

/**
 * Хүн × валют тус бүрийн цэвэр үлдэгдэл. ЗӨВХӨН status='open' бичлэг ороно
 * (хаагдсан өр үлдэгдэлд нөлөөлөхгүй). Тэг болж цэвэршсэн хосыг буцаахгүй.
 * Backend-ийн /debt-ledger/balances-тай ИЖИЛ дүрэм (frontend дахин тооцох
 * шаардлагатай үед — ж: optimistic update — зөрөхгүй байх баталгаа).
 * @param {Array} entries
 * @returns {{counterparty:string, currency:string, net:number, direction:string}[]}
 */
export function netBalances(entries) {
  // ⚠️ Нэр дотор зай байж болно ("Ээж эгч") тул түлхүүрийг задалж эргүүлэн
  // уншихгүй — задлагдсан утгыг Map-ийн VALUE-д хадгална.
  const map = new Map();
  for (const e of entries || []) {
    if (!e || e.status !== 'open') continue;
    const counterparty = String(e.counterparty || '').trim();
    if (!counterparty) continue;
    const currency = e.currency === 'EUR' ? 'EUR' : 'MNT';
    const key = `${currency} ${counterparty}`;
    const prev = map.get(key);
    if (prev) prev.net += signedAmount(e);
    else map.set(key, { counterparty, currency, net: signedAmount(e) });
  }
  const out = [];
  for (const b of map.values()) {
    if (b.net === 0) continue; // бүрэн цэвэршсэн — өр үлдээгүй
    out.push({ ...b, direction: b.net > 0 ? 'i_lent' : 'i_borrowed' });
  }
  out.sort((a, b) => a.counterparty.localeCompare(b.counterparty) || a.currency.localeCompare(b.currency));
  return out;
}

/**
 * Хүн бүрээр бүлэглэсэн үлдэгдэл (UI-д нэг хүн = нэг карт, дотор нь валютууд).
 * @returns {{counterparty:string, lines:{currency,net,direction}[]}[]}
 */
export function groupByCounterparty(balances) {
  const map = new Map();
  for (const b of balances || []) {
    if (!map.has(b.counterparty)) map.set(b.counterparty, []);
    map.get(b.counterparty).push({ currency: b.currency, net: b.net, direction: b.direction });
  }
  return [...map.entries()]
    .map(([counterparty, lines]) => ({ counterparty, lines }))
    .sort((a, b) => a.counterparty.localeCompare(b.counterparty));
}

/**
 * Нийт дүр зураг: надад хэдэн төгрөг/евро ирэх ба хэдийг өгөх вэ (валют тусад).
 * @returns {{MNT:{owedToMe:number, iOwe:number}, EUR:{owedToMe:number, iOwe:number}}}
 */
export function totalsByCurrency(balances) {
  const zero = () => ({ owedToMe: 0, iOwe: 0 });
  const out = { MNT: zero(), EUR: zero() };
  for (const b of balances || []) {
    const bucket = out[b.currency] || (out[b.currency] = zero());
    if (b.net > 0) bucket.owedToMe += b.net;
    else bucket.iOwe += -b.net;
  }
  return out;
}

/**
 * EUR дүнг MNT-ээр ХАРУУЛАХ (зөвхөн display). Ханш байхгүй/буруу бол null —
 * дуудагч тал "≈" мөрийг харуулахгүй (хуурамч тоо гаргахаас сэргийлнэ).
 * @param {number} amount  EUR дүн
 * @param {number|null|undefined} eurMnt  амьд эсвэл кэшлэгдсэн ханш
 * @returns {number|null}
 */
export function eurToMntDisplay(amount, eurMnt) {
  // ⚠️ Арифметик нь ЗӨВХӨН config/currency.js-д (§13.9) — тэр нь null/undefined
  // дүн, дутуу/0 ханшийг ТОДОРХОЙ таслаж `null` буцаана (Number(null)===0 тул
  // эс бөгөөс "дүн байхгүй" гэдгийг "0₮" гэж ХУДАЛ харуулна).
  return toMnt(amount, 'EUR', { eurMnt });
}

/**
 * Нэг үлдэгдлийн мөрийн монгол өгүүлбэр: "Болд танд ... өртэй" /
 * "Та Болдод ... өртэй". Дүнг форматлах нь дуудагчийн ажил (money()),
 * энд зөвхөн бүтэц + чиглэлийн үг.
 * @returns {{subject:string, verb:string, isOwedToMe:boolean, abs:number}}
 */
export function balancePhrase(balance) {
  const isOwedToMe = balance.net > 0;
  return {
    subject: isOwedToMe ? `${balance.counterparty} танд` : `Та ${balance.counterparty}-д`,
    verb: 'өртэй',
    isOwedToMe,
    abs: Math.abs(balance.net),
  };
}

// ===================== ХЭСЭГЧИЛСЭН ХАСАЛТ (split) =====================
//  ⚠️ Гүйлгээ ХЭЗЭЭ Ч бүхлээрээ алга болохгүй: 90,000₮-ийн зоогийн газрын
//  дансны 55,000₮ нь найзуудынх бол ӨӨРИЙН 35,000₮ ангилалдаа үлдэх ЁСТОЙ.
//  Backend `amount - excluded_amount`-ыг нийлбэрлэдэг; энд зөвхөн ХАРУУЛАХ тооцоо.
//  ⚠️ Үлдэгдэл (balance) энэ тооцоонд ОГТ хамаарахгүй — тэнд ҮРГЭЛЖ бүтэн дүн.

const SPLIT_EPS = 1e-6;

/** Өрийн бичлэг холбогдсон гүйлгээнээсээ хэдийг эзлэх вэ (NULL → бичлэгийн дүн). */
export function effectiveShare(entry) {
  const raw = entry?.exclusionShare;
  const n = raw == null ? Number(entry?.amount) : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Тухайн гүйлгээнээс ХЭДИЙГ нэмж хасах боломжтой вэ (шинэ хувь хэмжээний дээд хязгаар). */
export function remainingExcludable(txn) {
  const amount = Number(txn?.amount);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const excluded = Number(txn?.excluded_amount) || 0;
  return Math.max(0, amount - excluded);
}

/**
 * Гүйлгээний мөрөнд харуулах хасалтын тэмдэглэгээ. Хасалтгүй бол null
 * (тэмдэглэгээ огт харуулахгүй — цэвэр жагсаалт).
 * @returns {{full:boolean, excluded:number, net:number}|null}
 */
export function exclusionMarker(txn) {
  const amount = Number(txn?.amount);
  const excluded = Number(txn?.excluded_amount) || 0;
  if (!Number.isFinite(amount) || excluded <= 0) return null;
  return {
    full: excluded + SPLIT_EPS >= amount, // бүхэлдээ бусдынх
    excluded,
    net: Math.max(0, amount - excluded),
  };
}

// ===================== ХЭСЭГЧИЛСЭН БУЦААЛТ (019) =====================
//  ⚠️ Буцаалт нь эх бичлэгийг ЗАСАХГҮЙ — ЭСРЭГ чиглэлтэй ТУСДАА эвент.
//  Тиймээс netBalances() дээрх тэмдэгтэй нийлбэр нь ӨӨРЧЛӨЛТГҮЙГЭЭР зөв:
//     +50,000 (i_lent) + −20,000 (буцаалт, i_borrowed) = 30,000.
//  Энд зөвхөн ХАРУУЛАХ туслахууд.

/** Энэ мөр нь буцаалтын эвент мөн үү (эх бичлэг БИШ)? */
export function isRepayment(entry) {
  return entry?.repaysEntryId != null;
}

/**
 * Эх бичлэгийн үлдэгдэл өр. Сервер `outstanding`-ыг тооцоолж илгээдэг тул
 * үүнийг ЭХЛЭЭД хэрэглэнэ (нэг эх сурвалж); байхгүй бол бүтэн дүн.
 * ⚠️ Буцаалтын эвент өөрөө "үлдэгдэлтэй" БИШ — 0.
 */
export function outstandingOf(entry) {
  if (isRepayment(entry)) return 0;
  const server = Number(entry?.outstanding);
  if (Number.isFinite(server)) return Math.max(0, server);
  return Math.max(0, Number(entry?.amount) || 0);
}

export default {
  signedAmount, netBalances, groupByCounterparty, totalsByCurrency, eurToMntDisplay, balancePhrase,
  effectiveShare, remainingExcludable, exclusionMarker,
  isRepayment, outstandingOf,
};
