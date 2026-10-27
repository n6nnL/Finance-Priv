// ============================================================
//  discord/notify.js — embed + товчлуур бүтээх, мэдэгдэл илгээх
//
//  ★ ҮЛДЭГДЭЛ EMBED ДЭЭР. `transactions.account_balance` (миграц 012) нь
//  и-мэйлээс задарсан ГҮЙЛГЭЭНИЙ ДАРААХ үлдэгдэл. NULL (parser задлаагүй) бол
//  талбар ОГТ ГАРАХГҮЙ — bot ХЭЗЭЭ Ч үлдэгдлийг тооцоолж/нөхөж бичихгүй
//  (§13.5 «Хуурамч тоо гаргахгүй»). Доод хязгаарын (budgetFloor) сэрэмжлүүлэг нь
//  ЗӨВХӨН тухайн мөр owner-ийн ХАМГИЙН СҮҮЛИЙН үлдэгдэлтэй мөр үед гарна —
//  хуучин/backfill мөрийн ТҮҮХЭН үлдэгдлээр «доош оров» гэж хуурамч дуугарахгүй.
// ============================================================

import { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { encodeButtonId, encodeEditButtonId, encodeFieldButtonId } from './categories.js';
import { isPendingTxn, detailFieldFor } from '../config/transactionActions.js';
import { listCategoriesWithIdFor } from '../config/categories.js';
import { ubTimeLabel } from '../config/txfields.js';

const COLOR_EXPENSE = 0xef4444; // улаан
const COLOR_INCOME = 0x22c55e; // ногоон
const COLOR_PENDING = 0xf59e0b; // улбар шар (ангилаагүй)

export function fmtMoney(n) {
  if (n == null) return '-';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(n)) + '₮';
}

export function fmtDate(d) {
  if (!d) return '-';
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(d);
}

/**
 * Огноо + (боломжтой бол) мэдэгдэл ирсэн цаг: "2026-08-05 · 14:32".
 * email_received_at NULL бол ЗӨВХӨН огноо — хуурамч "00:00" ХЭЗЭЭ Ч гаргахгүй.
 * Цагийг ISO UTC-ээс УБ (Asia/Ulaanbaatar) болгож дундын ubTimeLabel хөрвүүлнэ.
 */
export function fmtDateTime(tx) {
  const date = fmtDate(tx?.txn_date);
  const time = ubTimeLabel(tx?.email_received_at);
  return time ? `${date} · ${time}` : date;
}

/** Харуулах нэр: газрын нэр (merchant_place) байвал тэр, үгүй бол description */
export function displayName(tx) {
  return tx.merchant_place || tx.description || '(тайлбаргүй)';
}

/**
 * Доод хязгаар (budgetFloor) хүчинтэй тоо эсэх. Хязгаар тавиагүй (null), 0,
 * сөрөг, NaN/Infinity, тоо биш — БҮГД «хязгаар байхгүй» (сэрэмжлүүлэг гарахгүй).
 * Эвдэрсэн тохиргоо нь мэдэгдлийг унагаах шалтгаан БИШ.
 */
function validFloor(floor) {
  const n = Number(floor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Үлдэгдлийн embed талбар — утгатай бол объект, үгүй бол `null`
 * (null үед дуудагч талбарыг ОГТ нэмэхгүй).
 *
 * @param {object} tx                        гүйлгээний мөр (`account_balance`)
 * @param {object} [opts]
 * @param {number|null} [opts.budgetFloor]   owner-ийн доод хязгаар (₮) эсвэл null
 * @param {boolean} [opts.isLatestBalance]   энэ мөр нь owner-ийн ХАМГИЙН СҮҮЛИЙН
 *        үлдэгдэлтэй мөр эсэх. false/өгөөгүй бол дүн нь ТҮҮХЭН утга тул шошгонд
 *        «(тухайн үед)» гэж тэмдэглэгдэж, сэрэмжлүүлэг ГАРАХГҮЙ.
 */
export function balanceField(tx, opts = {}) {
  const bal = tx?.account_balance;
  // NULL / тоо биш → талбар байхгүй (bot ХЭЗЭЭ Ч үлдэгдэл тооцоолохгүй)
  if (bal == null || bal === '' || !Number.isFinite(Number(bal))) return null;
  const balance = Number(bal);
  const latest = opts.isLatestBalance === true;
  const floor = validFloor(opts.budgetFloor);

  // Сэрэмжлүүлэг: хязгаар хүчинтэй + доош оров + ЭНЭ мөр нь сүүлийн үлдэгдэл.
  if (latest && floor !== null && balance < floor) {
    return {
      name: 'Үлдэгдэл',
      value: `⚠️ ${fmtMoney(balance)} — доод хязгаар (${fmtMoney(floor)})-аас доош`,
      inline: true,
    };
  }
  return {
    // Сүүлийн биш бол шошгонд тэмдэглэнэ — хуучин дүнг «одоогийн» гэж
    // андуурахгүй (backfill/хоцорсон мэдэгдэл).
    name: latest ? 'Үлдэгдэл' : 'Үлдэгдэл (тухайн үед)',
    value: fmtMoney(balance),
    inline: true,
  };
}

/**
 * Гүйлгээний embed бүтээх — ЦЭВЭР функц (discord.js-ийн сүлжээний дуудлага
 * хийхгүй тул тусад нь тестлэгдэнэ).
 *
 * @param {object} tx     гүйлгээний мөр
 * @param {object} [opts] `{ budgetFloor, isLatestBalance }` — balanceField-ийн
 *        тайлбарыг үз. Өгөөгүй бол үлдэгдэл дүнгээрээ, сэрэмжлүүлэггүй,
 *        «(тухайн үед)» шошготой гарна (хуучин дуудлага найдвартай унана).
 */
export function buildEmbed(tx, opts = {}) {
  const isIncome = tx.type === 'income';
  const pending = isPendingTxn(tx);
  const color = pending ? COLOR_PENDING : isIncome ? COLOR_INCOME : COLOR_EXPENSE;
  const sign = isIncome ? '+' : '-';

  const bal = balanceField(tx, opts);
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`${sign}${fmtMoney(tx.amount)}  ·  ${displayName(tx)}`)
    .addFields(
      { name: 'Огноо', value: fmtDateTime(tx), inline: true },
      { name: 'Төрөл', value: isIncome ? 'Орлого' : 'Зарлага', inline: true },
      { name: 'Данс', value: tx.account_last4 ? '••' + tx.account_last4 : '-', inline: true },
      // ★ Үлдэгдэл нь Огноо/Төрөл/Данс эгнээний ДАРАА — утгатай бол л нэмэгдэнэ
      ...(bal ? [bal] : []),
      { name: 'Ангилал', value: pending ? '❓ (ангилаагүй)' : '✅ ' + tx.category, inline: false }
    );
  if (tx.is_pos === 1) embed.setFooter({ text: '🏪 POS гүйлгээ' });
  else if (pending) embed.setFooter({ text: '↔ Шилжүүлэг/Төлбөр' });
  return embed;
}

/**
 * Танигдаагүй гүйлгээнд тохирох ангиллын товчлуурууд (эгнээнд 5).
 *
 * ★ customId дотор ангиллын ТОГТМОЛ id кодлогдоно (массив дахь байрлал БИШ) —
 * тиймээс CATEGORIES-ийн дараалал өөрчлөгдөх/дунд нь шинэ ангилал орох нь
 * илгээгдсэн товчнуудад ОГТ нөлөөлөхгүй. Давталтын байрлал (`pos`) нь зөвхөн
 * эгнээ таслах (Discord-ийн эгнээнд 5 товч) зорилготой.
 *
 * @param {number} txnId
 * @param {boolean} isPos
 * @param {'income'|'expense'|null} [type] гүйлгээний төрөл (шүүлтэд)
 */
export function buildButtonRows(txnId, isPos, type) {
  const opts = listCategoriesWithIdFor(type);
  const rows = [];
  for (let r = 0; r < Math.ceil(opts.length / 5); r++) {
    const row = new ActionRowBuilder();
    for (let pos = r * 5; pos < Math.min((r + 1) * 5, opts.length); pos++) {
      const { category, id } = opts[pos];
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(encodeButtonId(txnId, id, isPos)) // ★ тогтмол id
          .setLabel(category)
          .setStyle(ButtonStyle.Secondary)
      );
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Засварын эгнээ: "Ангилал засах" + "Талбар засах" (шошго дундын модулиас —
 * POS→Газрын нэр / бусад→Шалтгаан).
 */
export function buildEditRow(tx) {
  const detail = detailFieldFor(tx);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encodeEditButtonId(tx.id))
      .setLabel('✏️ Ангилал засах')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(encodeFieldButtonId(tx.id))
      .setLabel(`📝 ${detail.label} засах`)
      .setStyle(ButtonStyle.Secondary)
  );
}

/** Pending мөрөнд дан талбар засах эгнээ (ангилалгүйгээр — гурван client ижил чадвар). */
function buildFieldRow(tx) {
  const detail = detailFieldFor(tx);
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(encodeFieldButtonId(tx.id))
      .setLabel(`📝 ${detail.label} засах`)
      .setStyle(ButtonStyle.Secondary)
  );
}

/**
 * Гүйлгээний төлөвт тохирох component-ууд:
 *  - pending_review → ангиллын товчлуурууд + талбар засах
 *  - classified     → "Ангилал засах" + "Талбар засах" (дахин засах боломж)
 */
export function buildComponentsFor(tx) {
  return isPendingTxn(tx)
    ? [...buildButtonRows(tx.id, tx.is_pos === 1, tx.type), buildFieldRow(tx)]
    : [buildEditRow(tx)];
}

/**
 * Гүйлгээний мэдэгдэл илгээх.
 * - classified → embed + "Ангилал засах" товч
 * - pending_review → embed + ангиллын товчлуурууд
 * @param {object} [opts] `{ budgetFloor, isLatestBalance }` — embed-ийн үлдэгдлийн
 *        талбарт дамжина (bot.js нь poll цикл тутамд НЭГ удаа тооцож өгнө).
 * @returns {Promise<import('discord.js').Message>}
 */
export async function sendNotification(channel, tx, opts = {}) {
  return channel.send({ embeds: [buildEmbed(tx, opts)], components: buildComponentsFor(tx) });
}

export default {
  buildEmbed, balanceField, buildButtonRows, buildEditRow, buildComponentsFor,
  sendNotification, fmtMoney, fmtDate, fmtDateTime, displayName,
};
