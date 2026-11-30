// Ангиллын нэр/metadata (emoji/hex) + хуучин нэрийн mapping нь config/categories.js-д
// (★ single source). Энд зөвхөн frontend-ийн туслах функцууд.
//
// ⚠️ ТҮҮХ: энд `CATEGORY_COLORS` (10 ангиллын Tailwind badge класс) + `catColor()`
//    байсан. Тэр нь ангиллын өнгийг `CATEGORY_META`-аас ГАДНА ХАТУУ бичсэн
//    ХОЁР ДАХЬ эх сурвалж байсан бөгөөд 018-д нэмэгдсэн 2 ангилал тэнд
//    ОРООГҮЙ (чимээгүй «Бусад»-ын сааралд унах эрсдэлтэй). Grep-ээр
//    `catColor`-ыг dashboard-д ХЭН Ч импортлоогүй нь батлагдсан — бодит
//    рендер нь ҮРГЭЛЖ `catHex()` / `catEmoji()`-гаар (= `CATEGORY_META`,
//    динамик) явдаг. Тиймээс «Аялал жуулчлал» нэмэхэд dead code-ыг УСТГАВ
//    (§13.9 — дундын логик `config/`-д, давхардсан эх сурвалж байж БОЛОХГҮЙ).
//    Badge-ийн өнгө дахин хэрэгтэй болбол `catHex()` + `hexTint()`-ийг л
//    хэрэглэ, шинэ hard-code map БҮҮ үүсгэ.
import { OLD_TO_NEW, CATEGORY_META } from '../../../config/categories.js';
import { ubTimeLabel } from '../../../config/txfields.js';

export function catLabel(c) {
  if (c == null) return 'Ангилаагүй';
  return OLD_TO_NEW[c] || c;
}
export function catEmoji(c) {
  if (c == null) return '⏳';
  const name = OLD_TO_NEW[c] || c;
  return CATEGORY_META[name]?.emoji || '📦';
}
export function catHex(c) {
  if (c == null) return '#F0A93C';
  const name = OLD_TO_NEW[c] || c;
  return CATEGORY_META[name]?.hex || '#8A8275';
}
export function hexTint(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function displayDesc(row) {
  const desc = row.description || '-';
  const place = row.merchant_place || row.friendly_name;
  if (place) return `${place} (${desc})`;
  return desc;
}

export function dateLabel(d) {
  if (!d) return '-';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return d;
  return `${Number(m[2])}-р сарын ${Number(m[3])}`;
}

// Банкны мэдэгдэл ирсэн цаг (email_received_at, ISO UTC) → УБ цагаар 'HH:mm'.
// Утга байхгүй бол null — дуудагч тал ЮУ Ч харуулахгүй (хуурамч "00:00" гаргахгүй).
export function txnTimeLabel(row) {
  return ubTimeLabel(row?.email_received_at);
}

// Огнооны нүдэн дэх tooltip. Цаггүй мөрд null → title attribute огт нэмэгдэхгүй.
export function txnTimeTitle(row) {
  const t = txnTimeLabel(row);
  return t ? `Банкны мэдэгдэл ирсэн: ${t}` : undefined;
}

// ── Дүнг нуух (privacy) горим ──────────────────────────────────────────────
// Бүх мөнгөн дүн money()-оор дамждаг тул энэ ганц цэгээс нууна. Модул түвшний
// туг — App өөрийн state-тэй нь render үедээ applyAmountsMasked()-ээр тааруулна,
// ингэснээр доор render хийгдэх бүх money() дуудлага зөв утга уншина. Анхны
// ачаалалд localStorage-оос уншина (refresh хийсэн ч сонголт хадгалагдана).
let _amountsMasked = (() => {
  try { return localStorage.getItem('maskAmounts') === '1'; } catch { return false; }
})();
export function applyAmountsMasked(v) { _amountsMasked = !!v; }
export function isAmountsMasked() { return _amountsMasked; }

const nf = new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 2 });
export function money(n) {
  if (_amountsMasked) return '*****₮'; // нуусан үед — тоог харуулахгүй
  if (n == null) return '-';
  return nf.format(Number(n)) + '₮';
}

// EUR дүнгийн тоон хэсгийг форматлана (тэмдэгт '€' дуудах газраа өөрөө
// залгана — money()-той адил privacy-mask тугийг дагана).
const nfEur = new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 2 });
export function eurFmt(n) {
  if (_amountsMasked) return '*****';
  if (n == null) return '-';
  return nfEur.format(Number(n));
}

export function confLabel(c) {
  return { high: 'Өндөр', medium: 'Дунд', low: 'Бага' }[c] || c || '-';
}
export function confColor(c) {
  return (
    { high: 'bg-green-100 text-green-700', medium: 'bg-amber-100 text-amber-700', low: 'bg-red-100 text-red-700' }[c] ||
    'bg-slate-100 text-slate-600'
  );
}
