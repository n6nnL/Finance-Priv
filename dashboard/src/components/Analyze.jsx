import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { byCategoryTransactions } from '../lib/analytics.js';
import { money, catLabel, catEmoji, catHex, displayDesc } from '../lib/format.js';
import BalanceHistory from './BalanceHistory.jsx';
import DebtLedger from './DebtLedger.jsx';

const PERIODS = [
  { id: 1, label: 'Энэ сар' },
  { id: 3, label: '3 сар' },
  { id: 12, label: 'Жил' },
];

// Accordion-д нэг дор харуулах мөрийн дээд хязгаар — үүнээс дээш бол
// «Бүгдийг харах (N)» товч гарна (урт сар дэлгэцийг дүүргэхээс сэргийлнэ).
const PAGE = 20;

function monthShort(m) {
  const match = String(m || '').match(/^(\d{4})-(\d{2})$/);
  return match ? `${Number(match[2])}-р` : String(m || '').slice(0, 6);
}

function monthLabel(m) {
  const x = String(m || '').match(/^(\d{4})-(\d{2})$/);
  return x ? `${x[1]} оны ${Number(x[2])}-р сар` : String(m || '');
}

// Accordion дахь гүйлгээний огноо — жагсаалт нь НЭГ сарын дотор тул 'MM-DD'
// хангалттай (360px дээр `dateLabel()`-ийн "6-р сарын 10" хэтэрхий өргөн).
function mdLabel(d) {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[2]}-${m[3]}` : '—';
}

// API нь ангилаагүйг 'Ангилаагүй' мөрөөр буцаадаг. format.js-ийн emoji/өнгөний
// тусгай (⏳ / улбар шар) дүрэм нь null-ээр түлхүүрлэдэг тул түүн рүү буулгана.
const metaKey = (c) => (c === 'Ангилаагүй' ? null : c);

const cardCls = 'bg-cream-card border border-cream-border rounded-card p-[22px]';

// Гүйлгээний ЦЭВЭР дүн — шинжилгээний хувинд яг үүгээр тоологддог
// (`amount − excluded_amount`, §14 / migration 016).
const netOf = (t) => Number(t.amount) - Number(t.excluded_amount || 0);

/**
 * Ангиллын мөрийн ДООР газар дээрээ нээгдэх гүйлгээний жагсаалт (021, READ-ONLY).
 * ⚠️ Гол дүн нь ЦЭВЭР дүн — учир нь дээрх bar/donut-д яг тэр тоо нийлбэрлэгддэг
 *    тул хэрэглэгч жагсаалтыг нийлүүлж шалгах боломжтой байх ёстой. Хасалттай
 *    мөрд бүтэн дүнг бүдэг мөрөөр хажууд бичнэ (`TransactionTable`-д үүний эсрэг:
 *    тэр нь БҮРТГЭЛ тул ҮРГЭЛЖ бүтэн дүнг харуулдаг — үлдэгдлийн ертөнц).
 */
function CatDrill({ state, expanded, onExpand, onRetry }) {
  if (!state || state.loading) {
    return (
      <div className="pt-[10px] pb-[2px]" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-[10px] py-[9px] border-t border-[#F2EADC]">
            <span className="h-[11px] w-[42px] rounded-[4px] bg-[#F2EADC] animate-pulse shrink-0" />
            <span className="h-[11px] flex-1 rounded-[4px] bg-[#F2EADC] animate-pulse" />
            <span className="h-[11px] w-[64px] rounded-[4px] bg-[#F2EADC] animate-pulse shrink-0" />
          </div>
        ))}
      </div>
    );
  }
  if (state.error) {
    return (
      <div className="pt-[12px] pb-[4px] flex flex-col sm:flex-row sm:items-center gap-[10px]">
        <span className="text-[13px] text-[#C2544A] flex-1">Гүйлгээг татаж чадсангүй.</span>
        <button
          onClick={onRetry}
          className="h-[32px] px-[14px] rounded-full border border-cream-border bg-[#FFFDF9] text-[13px] font-medium text-[#3A352C] cursor-pointer self-start sm:self-auto"
        >
          Дахин оролдох
        </button>
      </div>
    );
  }
  const rows = state.rows || [];
  if (rows.length === 0) {
    return <div className="pt-[12px] pb-[4px] text-[13px] text-[#A39A8A]">Энэ сард гүйлгээ алга.</div>;
  }
  const shown = expanded ? rows : rows.slice(0, PAGE);
  return (
    <div className="pt-[8px] pb-[2px]">
      {shown.map((t) => {
        const excluded = Number(t.excluded_amount || 0) > 0;
        // Газрын нэр (merchant_place) нь displayDesc()-д аль хэдийн орсон тул
        // бүдэг дэд мөрөнд зөвхөн шалтгаан (note) гарна.
        const sub = t.note || null;
        return (
          <div key={t.id} className="flex items-start gap-[10px] py-[9px] border-t border-[#F2EADC]">
            <span className="text-[13px] text-[#A39A8A] whitespace-nowrap shrink-0 w-[42px] tabular-nums pt-[1px]">
              {mdLabel(t.txn_date)}
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] text-[#3A352C] break-words leading-[1.45]">{displayDesc(t)}</div>
              {sub && <div className="text-[13px] text-[#A39A8A] break-words leading-[1.45]">{sub}</div>}
              {excluded && (
                <div className="text-[13px] text-[#1F7A6B] whitespace-nowrap">
                  ↩ {money(t.excluded_amount)} хасав · бүтэн {money(t.amount)}
                </div>
              )}
            </div>
            <span className="font-display font-semibold text-[13px] whitespace-nowrap shrink-0 pt-[1px]">
              {money(netOf(t))}
            </span>
          </div>
        );
      })}
      {rows.length > PAGE && !expanded && (
        <button
          onClick={onExpand}
          className="mt-[10px] h-[32px] px-[14px] rounded-full border border-cream-border bg-[#FFFDF9] text-[13px] font-medium text-[#1F7A6B] cursor-pointer"
        >
          Бүгдийг харах ({rows.length})
        </button>
      )}
      <div className="mt-[10px] pt-[9px] border-t border-[#F2EADC] flex items-center gap-[10px] text-[13px] text-[#8C8578]">
        <span className="flex-1">{state.count} гүйлгээ</span>
        <span className="font-display font-semibold text-[#3A352C] whitespace-nowrap">{money(state.total)}</span>
      </div>
    </div>
  );
}

export default function Analyze() {
  const [monthly, setMonthly] = useState([]);
  const [period, setPeriod] = useState(6);
  const [selMonth, setSelMonth] = useState('');
  const [byCat, setByCat] = useState(null);
  const [catLoading, setCatLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [budgetFloor, setBudgetFloor] = useState(undefined); // undefined = ачаалж байна, null = тохируулаагүй
  // ── Accordion (021) ──────────────────────────────────────────────────────
  //  openCat: НЭГ л мөр нээлттэй (нэрээр, индексээр БИШ — §13.12).
  //  drill:   `${month}|${category}` түлхүүртэй lazy кэш; сар солигдоход ЦЭВЭРЛЭГДЭНЭ.
  //  expanded: «Бүгдийг харах» дарсан хувингууд.
  const [openCat, setOpenCat] = useState(null);
  const [drill, setDrill] = useState({});
  const [expanded, setExpanded] = useState({});
  const rowRefs = useRef({});

  // Хамгаалах доод хэмжээ — BalanceHistory-д (Тохиргоо Календарь дор байрладаг тул энд өөрөө уншина)
  useEffect(() => {
    let alive = true;
    api.getSettings().then((r) => { if (alive) setBudgetFloor(r.settings.budgetFloor); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // Сарын тренд + сонгогчийн жагсаалт
  useEffect(() => {
    setLoading(true);
    api.monthly(12)
      .then((m) => {
        const rows = m.data || [];
        setMonthly(rows);
        // Хамгийн сүүлийн (хамгийн шинэ) сарыг анхдагчаар сонгоно
        if (rows.length) setSelMonth(rows[rows.length - 1].month);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Сонгосон сарын ангиллын задаргаа (dedicated endpoint)
  useEffect(() => {
    if (!selMonth) return;
    setCatLoading(true);
    api.byCategory(selMonth)
      .then(setByCat)
      .catch(() => setByCat(null))
      .finally(() => setCatLoading(false));
  }, [selMonth]);

  // Сар солигдвол: нээлттэй accordion ХААГДАНА, кэш ЦЭВЭРЛЭГДЭНЭ (хуучин
  // сарын мөрүүд шинэ сарын хувин дор харагдах эрсдэлийг таслав).
  useEffect(() => {
    setOpenCat(null);
    setDrill({});
    setExpanded({});
  }, [selMonth]);

  const drillKey = (cat) => `${selMonth}|${cat}`;

  function loadDrill(cat) {
    const key = drillKey(cat);
    setDrill((d) => ({ ...d, [key]: { loading: true } }));
    byCategoryTransactions(selMonth, cat)
      .then((r) => setDrill((d) => ({
        ...d,
        [key]: { rows: r.rows || [], total: Number(r.total || 0), count: Number(r.count || 0) },
      })))
      .catch(() => setDrill((d) => ({ ...d, [key]: { error: true } })));
  }

  function toggleCat(cat) {
    const next = openCat === cat ? null : cat;
    setOpenCat(next);
    if (!next) return;
    // Lazy: ЗӨВХӨН первый удаа (кэшлэгдээгүй, алдаагүй бол) татна
    if (!drill[drillKey(cat)]) loadDrill(cat);
    // Дээрх мөр хаагдахад layout хөдөлдөг тул дарсан мөрийг харагдах байрлалд авчирна
    requestAnimationFrame(() => {
      rowRefs.current[cat]?.scrollIntoView({ block: 'nearest' });
    });
  }

  if (loading) return (
    <div className="flex items-center justify-center h-[200px] text-[#A39A8A] text-[14px]">
      Ачаалж байна...
    </div>
  );

  const shown = monthly.slice(-period);
  const maxV = Math.max(1, ...shown.flatMap(m => [m.income || 0, m.expense || 0]));
  const monthOptions = [...monthly].reverse().map(m => m.month);

  // Donut segments — ТОГТМОЛ өнгө (catHex), эмодзи (catEmoji) ашиглана
  const cats = byCat?.byCategory || [];
  const totalExp = byCat?.totalExpense || 0;
  const totalInc = byCat?.totalIncome || 0;
  const denom = totalExp || 1;
  const R = 48, C = 2 * Math.PI * R;
  let acc = 0;
  const donut = cats.map((row) => {
    const len = (row.total / denom) * C;
    const seg = { hex: catHex(metaKey(row.category)), dash: len, gap: C - len, offset: acc };
    acc += len;
    return seg;
  });

  return (
    <div className="flex flex-col gap-[18px]">
      {/* Period tabs */}
      <div className="flex gap-[8px]">
        {PERIODS.map(p => {
          const active = period === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className="h-[38px] px-[16px] border rounded-full font-body text-[13.5px] cursor-pointer"
              style={{
                borderColor: active ? '#1F7A6B' : '#EAE1D3',
                background: active ? '#1F7A6B' : '#FFFDF9',
                color: active ? '#fff' : '#6E665A',
                fontWeight: active ? 600 : 500,
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Monthly trend chart */}
      <div className={cardCls}>
        <div className="flex items-center justify-between mb-[6px] flex-wrap gap-[8px]">
          <div className="font-display font-semibold text-[17px]">Сарын тренд</div>
          <div className="flex gap-[16px] text-[13px] text-[#8C8578]">
            <span className="flex items-center gap-[6px]">
              <span className="w-[10px] h-[10px] rounded-[3px] bg-[#2E9E5B] inline-block" />Орлого
            </span>
            <span className="flex items-center gap-[6px]">
              <span className="w-[10px] h-[10px] rounded-[3px] bg-[#D8483B] inline-block" />Зарлага
            </span>
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="text-[#A39A8A] text-[14px] py-[20px]">Өгөгдөл алга</div>
        ) : (
          <div className="overflow-x-auto">
            <div className="flex items-end gap-[14px] h-[210px] pt-[24px]">
              {shown.map(m => (
                <div key={m.month} className="flex-1 min-w-[36px] flex flex-col items-center gap-[8px] h-full justify-end">
                  <div className="flex items-end gap-[4px] h-full w-full justify-center">
                    <div className="w-[14px] rounded-t-[6px]" style={{ background: 'linear-gradient(180deg,#3BB572,#2E9E5B)', height: `${((m.income || 0) / maxV) * 100}%`, minHeight: (m.income || 0) > 0 ? 4 : 0 }} />
                    <div className="w-[14px] rounded-t-[6px]" style={{ background: 'linear-gradient(180deg,#E55A4D,#D8483B)', height: `${((m.expense || 0) / maxV) * 100}%`, minHeight: (m.expense || 0) > 0 ? 4 : 0 }} />
                  </div>
                  <span className="text-[13px] text-[#8C8578] font-medium whitespace-nowrap">{monthShort(m.month)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Сарын ангиллын задаргаа (dedicated endpoint, сар сонгогчтой) */}
      <div className={cardCls}>
        <div className="flex items-center justify-between mb-[18px] flex-wrap gap-[10px]">
          <div className="font-display font-semibold text-[17px]">Мөнгө юунд урссан</div>
          <select
            value={selMonth}
            onChange={(e) => setSelMonth(e.target.value)}
            aria-label="Сар сонгох"
            className="h-[36px] px-[12px] border border-cream-border bg-cream-card text-[#3A352C] rounded-[10px] font-body font-medium text-[13.5px] cursor-pointer"
          >
            {monthOptions.length === 0 && <option value="">—</option>}
            {monthOptions.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </div>

        {catLoading ? (
          <div className="text-[#A39A8A] text-[14px] py-[24px] text-center">Ачаалж байна...</div>
        ) : cats.length === 0 ? (
          <div className="text-[#A39A8A] text-[14px] py-[28px] text-center">
            {monthLabel(selMonth)}-д зарлага алга.
            {totalInc > 0 && <div className="mt-[8px] text-[#2E9E5B] font-semibold">Орлого: +{money(totalInc)}</div>}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,240px)_1fr] gap-[22px]">
            {/* Donut */}
            <div className="flex flex-col items-center gap-[12px]">
              <div className="relative w-[200px] h-[200px]">
                <svg viewBox="0 0 120 120" width="200" height="200" style={{ transform: 'rotate(-90deg)' }}>
                  <circle cx="60" cy="60" r="48" fill="none" stroke="#F2EADC" strokeWidth="16" />
                  {donut.map((seg, i) => (
                    <circle key={i} cx="60" cy="60" r="48" fill="none" stroke={seg.hex} strokeWidth="16"
                      strokeDasharray={`${seg.dash} ${seg.gap}`} strokeDashoffset={-seg.offset} />
                  ))}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="text-[13px] text-[#8C8578]">Нийт зарлага</div>
                  <div className="font-display font-semibold text-[18px] text-[#D8483B]">{money(totalExp)}</div>
                </div>
              </div>
              {totalInc > 0 && (
                <div className="text-[13px] text-[#8C8578]">
                  Орлого: <span className="text-[#2E9E5B] font-semibold">+{money(totalInc)}</span>
                </div>
              )}
            </div>

            {/* Legend / category bars — мөр бүр ACCORDION (021): дарахад тэр мөрний
                ДООР тухайн сарын гүйлгээнүүд газар дээрээ нээгдэнэ. Нэг зэрэг
                ЗӨВХӨН нэг нээлттэй. Donut/bar-ын стиль ХӨНДӨГДӨӨГҮЙ. */}
            <div className="flex flex-col gap-[15px]">
              {cats.map((row) => {
                const pct = Math.round((row.total / denom) * 100);
                const hex = catHex(metaKey(row.category));
                const isOpen = openCat === row.category;
                const key = drillKey(row.category);
                return (
                  <div key={row.category} ref={(el) => { rowRefs.current[row.category] = el; }}>
                    <button
                      type="button"
                      onClick={() => toggleCat(row.category)}
                      aria-expanded={isOpen}
                      className="w-full text-left bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-[9px] mb-[7px]">
                        <span className="text-[17px] shrink-0">{catEmoji(metaKey(row.category))}</span>
                        {/* 360px дээр нэр нь truncate БИШ — үгийн заагаар мөр
                            тасарч БҮТНЭЭРЭЭ харагдана (ангиллын нэр нь таних
                            гол мэдээлэл). Түүнд зай гаргахын тулд утсан дээр
                            `N×` нуугдана (accordion-ы хөлд «N гүйлгээ» гэж
                            хэвээр харагдана) ба дүнгийн тогтмол өргөн тавигдахгүй. */}
                        <span className="font-medium text-[14px] flex-1 min-w-0 break-words">{catLabel(metaKey(row.category))}</span>
                        <span className="hidden sm:inline text-[13px] text-[#A39A8A] whitespace-nowrap">{row.count}×</span>
                        <span className="text-[13px] text-[#8C8578] font-medium whitespace-nowrap">{pct}%</span>
                        <span className="font-display font-semibold text-[14px] min-w-0 sm:min-w-[84px] text-right whitespace-nowrap">{money(row.total)}</span>
                        <svg
                          width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"
                          className="shrink-0 text-[#A39A8A]"
                          style={{ transform: `rotate(${isOpen ? 180 : 0}deg)`, transition: 'transform 200ms ease' }}
                        >
                          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4"
                            strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </div>
                      <div className="h-[9px] bg-[#F2EADC] rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: hex }} />
                      </div>
                    </button>

                    {/* Өндрийн гөлгөр transition — CSS grid-rows 0fr→1fr
                        (ШИНЭ dependency БАЙХГҮЙ, JS-ээр өндөр хэмжихгүй). */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateRows: isOpen ? '1fr' : '0fr',
                        transition: 'grid-template-rows 220ms ease',
                      }}
                    >
                      <div style={{ overflow: 'hidden', minHeight: 0 }}>
                        {isOpen && (
                          <CatDrill
                            state={drill[key]}
                            expanded={!!expanded[key]}
                            onExpand={() => setExpanded((e) => ({ ...e, [key]: true }))}
                            onRetry={() => loadDrill(row.category)}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Үлдэгдлийн график (тохиргоо-той холбоотой) — ТУСДАА, НЭМЭЛТ карт (дээрхийг хөндөхгүй) */}
      {budgetFloor !== undefined ? (
        <BalanceHistory
          budgetFloor={budgetFloor}
          onOpenSettings={() => { window.location.search = 'settings=1'; }}
        />
      ) : (
        <div className={cardCls}><div className="text-[14px] text-[#8C8578]">Ачаалж байна…</div></div>
      )}

      {/* Өр төлбөрийн дэвтэр — хүн хоорондын зээл (Календарь БИШ, энд байрлана) */}
      <DebtLedger />
    </div>
  );
}
