// ============================================================
//  lib/analytics.js — Шинжилгээний LAZY drill-down дуудалтууд (021)
//
//  Зорилго: «Мөнгө юунд урссан» картын ангиллын мөрийг accordion-оор нээхэд
//  тухайн сар+ангиллын ГҮЙЛГЭЭНҮҮДИЙГ зөвхөн ХЭРЭГЦЭЭТЭЙ ҮЕД (мөр ПЕРВЫЙ
//  удаа нээгдэхэд) татна. Серверийн хамруулах дүрэм нь `/analytics/by-category`
//  -тай ЯГ ИЖИЛ тул жагсаалтын цэвэр нийлбэр нь мөрөнд харагдах дүнтэй ТААРНА.
//
//  ⚠️ Токен сэргээх (refresh) логик нь `api.js`-ийн `req()`-д ГАНЦ эх
//     сурвалжтай (§13.9 — дундын логикийг давхардуулж бичихгүй). `req()` нь
//     экспортлогдоогүй тул энд ТОНОГ ХУУЛБАР бичих сонголт байсан ч ТАТГАЛЗАВ:
//     401 гарвал `api.js`-ийн ердийн дуудалтыг (`byCategory`) дайруулж
//     refresh-ийг ТҮҮГЭЭР хийлгээд НЭГ л удаа дахин оролдоно. Ингэснээр
//     refresh-ийн код хоёр газар амьдрахгүй.
//
//  ⚠️ READ-ONLY — энэ модуль гүйлгээг ХЭЗЭЭ Ч засахгүй (POST/PATCH байхгүй).
// ============================================================
import { api, getAccess } from './api.js';

/** Нэг удаагийн authed GET. Хариу OK биш бол status-тай Error throw хийнэ. */
async function authedGet(path) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${getAccess()}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json.error || `HTTP ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return json;
}

/**
 * Сонгосон сар + ангиллын хувин дахь гүйлгээнүүд.
 * `category` нь `/analytics/by-category`-ийн буцаасан хувингийн ЯГ ТЭР утга —
 * ангиллын НЭР эсвэл 'Ангилаагүй' псевдо-хувин (⚠️ индекс/дараалал БИШ, §13.12).
 * @returns {Promise<{month:string, category:string, rows:Array, total:number, count:number}>}
 */
export async function byCategoryTransactions(month, category) {
  const path = `/api/analytics/by-category/transactions?month=${encodeURIComponent(month)}`
    + `&category=${encodeURIComponent(category)}`;
  try {
    return await authedGet(path);
  } catch (err) {
    if (err?.status !== 401) throw err;
    // access token хугацаа дууссан байж магадгүй → api.js-ийн req() дээр
    // refresh-ийг хийлгээд нэг л удаа дахин оролдоно (refresh-ийн ГАНЦ эх
    // сурвалжийг хүндэтгэв). Тэр нь ч унавал алдаа дээш гарч, UI «Дахин
    // оролдох» товч харуулна.
    await api.byCategory(month);
    return authedGet(path);
  }
}
