import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { money, moneySigned } from '../lib/format.js';
import { toMnt, fromMnt } from '../../../config/currency.js';

// Гар аргаар удирдсан хөрөнгө (бэлэн мөнгө/EUR) — Голомт Gmail listener харахгүй
// мөнгө. BudgetTracker/BalanceHistory-аас тусдаа, НЭМЭЛТ view (тэднийг хөндөхгүй).
// amount нь entry-ийн ЭХ валютаараа (currency талбараар заасан) хадгалагдана —
// EUR мөрийг хэзээ ч MNT болгож хувиргаж хадгалдаггүй. MNT рүү хөрвүүлэлт зөвхөн
// дэлгэцэнд харуулах агшинд, өнөөдрийн (эсвэл сүүлд амжилттай татсан) ханшаар.
//
// ★ ВАЛЮТЫН МОДЕЛЬ (нэг тогтсон):
//   • Нийт үлдэгдлийг ХОЁР хэлбэрээр харуулна — ₮ нь үндсэн тоо, мөн ЯГ ТЭР
//     нийт дүн €-гээр (`fromMnt`). Хоёул ижил дүнгийн хоёр харагдац.
//   • Хөрвүүлэлт ЗӨВХӨН ЭНД (frontend), `/api/fx-rates`-ийн амьд ханшаар;
//     амьд ханш унавал тохиргооны `eurMnt` рүү fallback; аль ч ханш байхгүй
//     бол хөрвүүлэлт ОГТ ХИЙХГҮЙ (§13.5). Аль ханш хэрэглэснийг доор бичнэ.
//   • BACKEND ХЭЗЭЭ Ч ХӨРВҮҮЛДЭГГҮЙ — `balance` нь {mnt, eur} тусдаа.
//   • ⚠️ Задаргааны мөр ТЭМДЭГ (sign) ХАДГАЛНА (`moneySigned`): цэвэр EUR
//     үлдэгдэл СӨРӨГ байж болно, Math.abs нь тэр мэдээллийг гээдэг байсан.

const TEAL = '#1F7A6B';
const RED = '#D8483B';

const emptyForm = { date: '', type: 'deposit', currency: 'MNT', amount: '', note: '' };

const inputCls = 'h-[42px] px-[12px] border-[1.5px] border-cream-input rounded-[10px] bg-white font-body text-[14px] text-[#2A2722] outline-none w-full min-w-0';
const labelCls = 'text-[13px] font-medium text-[#6E665A] mb-[6px] block';
const cardCls = 'bg-cream-card border border-cream-border rounded-card p-[18px] flex flex-col gap-[16px]';

export default function ManualSavings({ settings }) {
  const [data, setData] = useState(null); // { rows, balance:{mnt,eur} } | null (ачаалж байна)
  const [err, setErr] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  // Өнөөдрийн амьд ханш — EUR мөрийг дэлгэцэд MNT-руу хөрвүүлж харуулахад.
  const [fx, setFx] = useState(null); // { usdMnt, eurMnt, asOf, cached, stale } | null

  const load = useCallback(async () => {
    try {
      const r = await api.manualSavings();
      setData({ rows: r.data, balance: r.balance });
    } catch (e) {
      setErr(e.message || 'Ачаалж чадсангүй');
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.fxRates().then(setFx).catch(() => {});
  }, []);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const resetForm = () => { setForm(emptyForm); setEditingId(null); setFormErr(''); };

  const startEdit = (row) => {
    setEditingId(row.id);
    setForm({
      date: row.date,
      type: row.type,
      currency: row.currency || 'MNT',
      amount: String(row.amount),
      note: row.note || '',
    });
    setFormErr('');
  };

  const submit = async () => {
    setFormErr('');
    const amount = Number(form.amount);
    if (!form.date) { setFormErr('Огноо шаардлагатай'); return; }
    if (!(amount > 0)) { setFormErr(form.currency === 'EUR' ? 'EUR дүн эерэг байх ёстой' : 'MNT дүн эерэг байх ёстой'); return; }
    const payload = {
      date: form.date,
      type: form.type,
      currency: form.currency,
      amount,
      note: form.note.trim() || null,
    };
    setSaving(true);
    try {
      if (editingId) await api.updateManualSaving(editingId, payload);
      else await api.addManualSaving(payload);
      resetForm();
      await load();
    } catch (e) {
      setFormErr(e.body?.error || e.message || 'Хадгалахад алдаа гарлаа');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      await api.deleteManualSaving(id);
      if (editingId === id) resetForm();
      await load();
    } catch { /* ignore — жагсаалт хэвээр, дараа дахин оролдож болно */ }
  };

  if (err) return <div className={cardCls}><div className="text-[14px] text-[#D8483B]">{err}</div></div>;
  if (!data) return <div className={cardCls}><div className="text-[14px] text-[#8C8578]">Ачаалж байна…</div></div>;

  const { rows, balance } = data; // balance = { mnt, eur } — backend хөрвүүлээгүй

  // ── Ханшийн сонголт: амьд FX → тохиргооны eurMnt → байхгүй ──────────────
  // `rates` нь config/currency.js-ийн гэрээт хэлбэр ({eurMnt}); аль нь ч
  // байхгүй бол null → хөрвүүлэлт хийгдэхгүй, хуурамч тоо гарахгүй.
  const liveEurMnt = Number(fx?.eurMnt) > 0 ? Number(fx.eurMnt) : null;
  const settingsEurMnt = Number(settings?.eurMnt) > 0 ? Number(settings.eurMnt) : null;
  const eurRate = liveEurMnt ?? settingsEurMnt;
  const rateSource = liveEurMnt != null ? (fx?.stale ? 'stale' : 'live') : settingsEurMnt != null ? 'settings' : null;
  const rates = eurRate != null ? { eurMnt: eurRate } : null;

  // EUR хэсгийг ₮ болгож нийт дүнг гаргана (ханшгүй бол EUR нь нийлбэрт
  // ОРОХГҮЙ — тэр тохиолдолд доор тусад нь сэрэмжлүүлнэ).
  const eurConverted = balance.eur !== 0 ? toMnt(balance.eur, 'EUR', rates) : 0;
  const combinedMnt = balance.mnt + (eurConverted ?? 0);
  const balNeg = combinedMnt < 0;
  const showEurCaveat = balance.eur !== 0 && eurConverted == null;
  // ЯГ ТЭР нийт дүнг €-гээр (хоёр дахь харагдац).
  const combinedEur = fromMnt(combinedMnt, 'EUR', rates);

  return (
    <div className={cardCls}>
      <div className="flex items-center justify-between flex-wrap gap-[8px]">
        <div className="font-display font-semibold text-[17px]">Гар аргаар удирдсан хөрөнгө</div>
      </div>
      <div className="text-[13px] text-[#A39A8A] leading-[1.5]">
        Банкны имэйлээр харагдахгүй мөнгө (гэрт байгаа бэлэн EUR, хараахан хөрвүүлээгүй хэсэг г.м) — эндээс гараар нэмнэ/засна.
      </div>

      <div className="rounded-[12px] p-[16px] text-white" style={{ background: 'linear-gradient(135deg,#1F7A6B,#2E9E7E)' }}>
        <div className="text-[13px] text-[rgba(255,255,255,0.82)] mb-[6px]">Гар аргаар удирдсан үлдэгдэл</div>
        {/* Нийт дүн — ₮ нь үндсэн тоо, ЯГ ТЭР дүн € нь хажууд/доор нь */}
        <div className="flex flex-wrap items-baseline gap-x-[10px] gap-y-[2px]">
          <span className="font-display font-semibold text-[26px] tracking-[-0.5px] whitespace-nowrap">
            {balNeg ? '−' : ''}{money(Math.abs(combinedMnt))}
          </span>
          {combinedEur != null && (
            <span className="font-display font-semibold text-[16px] text-[rgba(255,255,255,0.86)] whitespace-nowrap">
              ≈ {moneySigned(combinedEur, 'EUR')}
            </span>
          )}
        </div>

        {showEurCaveat && (
          <div className="text-[13px] text-[rgba(255,255,255,0.75)] mt-[4px] whitespace-nowrap">
            + {moneySigned(balance.eur, 'EUR')} (ханш алга — нийлбэрт ороогүй)
          </div>
        )}

        {/* ★ Задаргаа — ТЭМДЭГ ХАДГАЛНА (цэвэр EUR сөрөг байж болно) */}
        {balance.eur !== 0 && (
          <div className="text-[13px] text-[rgba(255,255,255,0.75)] mt-[4px] flex flex-wrap gap-x-[8px]">
            <span className="whitespace-nowrap">Төгрөгөөр: {moneySigned(balance.mnt)}</span>
            <span className="whitespace-nowrap">· Еврогоор: {moneySigned(balance.eur, 'EUR')}</span>
          </div>
        )}

        {/* Аль ханш хэрэглэснийг ил хэлнэ (хэрэглэгч тоог шалгах боломжтой) */}
        {rateSource && (
          <div className="text-[13px] text-[rgba(255,255,255,0.65)] mt-[4px] whitespace-nowrap">
            {rateSource === 'live' && `Өнөөдрийн ханшаар: ${money(eurRate)}/€`}
            {rateSource === 'stale' && `Сүүлд татсан ханшаар: ${money(eurRate)}/€`}
            {rateSource === 'settings' && `Тохиргооны ханшаар: ${money(eurRate)}/€ (амьд ханш татагдсангүй)`}
          </div>
        )}
      </div>

      {/* Форм: нэмэх/засах */}
      <div className="bg-white border border-cream-border rounded-[12px] p-[14px] flex flex-col gap-[12px]">
        <div className="font-display font-semibold text-[14px]">{editingId ? 'Мөр засах' : 'Шинэ мөр нэмэх'}</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-[10px]">
          <div>
            <label className={labelCls}>Огноо</label>
            <input type="date" className={inputCls} value={form.date} onChange={(e) => set({ date: e.target.value })} />
          </div>
          <div>
            <label className={labelCls}>Төрөл</label>
            <select className={inputCls} value={form.type} onChange={(e) => set({ type: e.target.value })}>
              <option value="deposit">Орлого (нэмэгдэл)</option>
              <option value="withdrawal">Зарлага (хасагдал)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Валют</label>
            <select className={inputCls} value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              <option value="MNT">MNT (₮)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>{form.currency === 'EUR' ? 'EUR дүн (заавал)' : 'MNT дүн (заавал)'}</label>
            <input type="number" inputMode="decimal" className={inputCls}
              placeholder={form.currency === 'EUR' ? 'ж: 100' : 'ж: 391000'}
              value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
          </div>
        </div>
        <div>
          <label className={labelCls}>Тэмдэглэл (сонголт)</label>
          <input className={inputCls} placeholder="ж: цалингийн үлдэгдэл" value={form.note} onChange={(e) => set({ note: e.target.value })} />
        </div>
        {formErr && <div className="text-[13px] text-[#D8483B]">{formErr}</div>}
        <div className="flex items-center gap-[10px] flex-wrap">
          <button onClick={submit} disabled={saving}
            className="h-[42px] px-[20px] border-none bg-brand text-white font-body font-semibold text-[14px] rounded-[10px] cursor-pointer whitespace-nowrap disabled:opacity-60">
            {saving ? 'Хадгалж байна…' : editingId ? 'Хадгалах' : '+ Нэмэх'}
          </button>
          {editingId && (
            <button onClick={resetForm}
              className="h-[42px] px-[16px] border border-cream-border bg-white rounded-[10px] text-[14px] font-medium text-[#6E665A] cursor-pointer whitespace-nowrap">
              Цуцлах
            </button>
          )}
        </div>
      </div>

      {/* Жагсаалт */}
      <div className="flex flex-col gap-[10px]">
        {rows.length === 0 && <div className="text-[13px] text-[#A39A8A]">Мөр алга</div>}
        {rows.map((r) => (
          <div key={r.id}
            className="flex flex-col gap-[4px] sm:flex-row sm:items-center sm:gap-[10px] border-b border-cream-border pb-[10px] last:border-none last:pb-0">
            <span className="text-[13px] text-[#8C8578] whitespace-nowrap shrink-0">{r.date}</span>
            <span className="text-[13px] font-medium whitespace-nowrap shrink-0" style={{ color: r.type === 'deposit' ? TEAL : RED }}>
              {r.type === 'deposit' ? '↓ Орлого' : '↑ Зарлага'}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] text-[#6E665A]">
              {r.note || ''}
              {r.currency !== 'EUR' && r.amountEur != null && r.exchangeRate != null && (
                <span className="text-[#A39A8A]"> ({money(r.amountEur, 'EUR')} × {r.exchangeRate})</span>
              )}
            </span>
            <span className="font-display font-semibold text-[14px] whitespace-nowrap shrink-0" style={{ color: r.type === 'deposit' ? TEAL : RED }}>
              {r.type === 'deposit' ? '+' : '−'}
              {r.currency === 'EUR' ? (
                <>
                  {money(r.amount, 'EUR')}
                  {toMnt(r.amount, 'EUR', rates) != null && (
                    <span className="text-[13px] font-normal text-[#A39A8A]"> ≈ {money(toMnt(r.amount, 'EUR', rates))}</span>
                  )}
                </>
              ) : (
                money(r.amount)
              )}
            </span>
            <div className="flex items-center gap-[6px] shrink-0">
              <button onClick={() => startEdit(r)} aria-label="Засах"
                className="w-[32px] h-[32px] rounded-[8px] border border-cream-border bg-white text-[#6E665A] text-[14px] cursor-pointer flex items-center justify-center">✎</button>
              <button onClick={() => remove(r.id)} aria-label="Устгах"
                className="w-[32px] h-[32px] rounded-[8px] border border-cream-border bg-white text-[#C2698F] text-[14px] cursor-pointer flex items-center justify-center">🗑</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
