import { useMemo, useState } from 'react'
import type { ExpDim, StatMode, TxKind } from '../logic'
import type { Slot, Tx } from '../types'
import { BUCKETS, BUCKET_META, catMeta } from '../types'
import { useStore } from '../store'
import { BudgetFull } from '../components/Budget'
import { drillTxs, investDelta, money, myAmount, rankBy, monthLabel, rangeStats, netWorthHistory, projectList, shiftMonth, thisMonth, todayStr } from '../logic'
import { Money, Segmented, Sheet } from '../components/ui'
import { Donut, INVEST_COLOR, IOChart, TotalOverview, NetWorthChart, RankBars, TrendChart } from '../components/charts'
import { TxRow } from '../components/TxRow'
import { IconChevron, IconChevronL } from '../components/icons'

type Unit = 'year' | 'month' | 'week' | 'custom'
const addDays = (d: string, n: number) => {
  const [y, m, dd] = d.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10)
}
/** 週一為一週的第一天 */
const mondayOf = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number)
  const wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay()
  return addDays(d, -((wd + 6) % 7))
}
const DIM_LABEL: Record<ExpDim, string> = { cat: '分類', project: '專案', account: '帳戶' }
const lastDayOf = (m: string) => `${m}-${String(new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`

type Pick = { type: 'expense' | 'income'; key: string; slot?: Slot } | { type: 'invest' }

export function Analytics({ onOpenProject, onOpenTx }: { onOpenProject: (p: string) => void; onOpenTx: (t: Tx) => void }) {
  const s = useStore()
  const { state } = s
  const cur = thisMonth()
  const today = todayStr()
  const [unit, setUnit] = useState<Unit>('month')
  const [anchor, setAnchor] = useState(today)
  const [kind, setKind] = useState<TxKind>('all')
  const [mode, setMode] = useState<StatMode>('spend')
  const [byGroup, setByGroup] = useState<'cat' | 'group'>('cat')
  const [dim, setDim] = useState<ExpDim>('cat')
  const [pick, setPick] = useState<Pick | null>(null)
  const [cStart, setCStart] = useState(`${shiftMonth(cur, -2)}-01`)
  const [cEnd, setCEnd] = useState(todayStr())
  const year = anchor.slice(0, 4)
  const [start, end] =
    unit === 'month' ? [`${anchor.slice(0, 7)}-01`, lastDayOf(anchor.slice(0, 7))]
    : unit === 'year' ? [`${year}-01-01`, `${year}-12-31`]
    : unit === 'week' ? [mondayOf(anchor), addDays(mondayOf(anchor), 6)]
    : cStart <= cEnd ? [cStart, cEnd] : [cEnd, cStart]
  const single = unit === 'month'
  const step = (dir: 1 | -1) =>
    setAnchor(
      unit === 'year' ? `${Number(year) + dir}-01-01`
      : unit === 'month' ? `${shiftMonth(anchor.slice(0, 7), dir)}-01`
      : addDays(mondayOf(anchor), dir * 7),
    )
  const atLatest = unit === 'custom' || end >= today
  const periodLabel =
    unit === 'year' ? year
    : unit === 'month' ? start.slice(0, 7)
    : `${start} – ${end.slice(5)}`
  const quick = (k: 'this' | 'last' | 'year' | 'week') => {
    if (k === 'this') { setUnit('month'); setAnchor(today) }
    if (k === 'last') { setUnit('month'); setAnchor(`${shiftMonth(cur, -1)}-01`) }
    if (k === 'year') { setUnit('year'); setAnchor(today) }
    if (k === 'week') { setUnit('week'); setAnchor(today) }
  }
  const quickOn = unit === 'month' && start.slice(0, 7) === cur ? 'this'
    : unit === 'month' && start.slice(0, 7) === shiftMonth(cur, -1) ? 'last'
    : unit === 'year' && year === cur.slice(0, 4) ? 'year'
    : unit === 'week' && start === mondayOf(today) ? 'week' : ''
  const month = start.slice(0, 7)
  const R = useMemo(() => rangeStats(state, start, end, mode), [state, start, end, mode])
  const rankedExp = useMemo(() => rankBy(state, start, end, dim, 'expense'), [state, start, end, dim])
  const rankedInc = useMemo(() => rankBy(state, start, end, dim, 'income'), [state, start, end, dim])
  const hist = netWorthHistory(state, 6)
  const rangeLabel = unit === 'year' ? `${year} 年` : single ? monthLabel(month) : unit === 'week' ? `週 ${start.slice(5).replace('-', '/')}（一）– ${end.slice(5).replace('-', '/')}（日）` : `${start.replace(/-/g, '/')} – ${end.replace(/-/g, '/')}`
  const showExp = kind === 'all' || kind === 'expense'
  const showInc = kind === 'all' || kind === 'income'
  const keys = (kind === 'all' ? ['income', 'expense', 'invest'] : kind === 'income' ? ['income'] : ['expense']) as ('income' | 'expense' | 'invest')[]
  const expData = dim === 'cat' ? { cats: R.expCats, total: R.expense } : rankedExp
  const incData = dim === 'cat' ? { cats: R.incCats, total: R.income } : rankedInc

  return (
    <div className="page">
      <section className="card filter-card">
        <Segmented<Unit>
          value={unit}
          onChange={(u) => { setUnit(u); if (u !== 'custom') setAnchor(end < today ? end : today) }}
          options={[
            { value: 'year', label: '年' },
            { value: 'month', label: '月' },
            { value: 'week', label: '週' },
            { value: 'custom', label: '自訂區間' },
          ]}
        />
        {unit !== 'custom' ? (
          <div className="period-step">
            <button className="icon-btn" onClick={() => step(-1)} aria-label="上一期"><IconChevronL size={20} /></button>
            <span className="period-label num">{periodLabel}</span>
            <button className="icon-btn" disabled={atLatest} onClick={() => step(1)} aria-label="下一期"><IconChevron size={20} /></button>
          </div>
        ) : (
          <div className="two-col">
            <label className="field"><span className="field-label">開始</span><input type="date" value={cStart} onChange={(e) => setCStart(e.target.value)} /></label>
            <label className="field"><span className="field-label">結束</span><input type="date" value={cEnd} onChange={(e) => setCEnd(e.target.value)} /></label>
          </div>
        )}
        <div className="year-pick quick">
          {([['this', '本月'], ['last', '上月'], ['year', '年度'], ['week', '本週']] as const).map(([k, l]) => (
            <button key={k} className={`chip ${quickOn === k ? 'on' : ''}`} onClick={() => quick(k)}>{l}</button>
          ))}
        </div>
        <Segmented<TxKind>
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: '全部' },
            { value: 'expense', label: '支出' },
            { value: 'income', label: '收入' },
          ]}
        />
        {kind !== 'income' && (
          <Segmented<StatMode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'spend', label: '消費（刷卡日）' },
              { value: 'cash', label: '實際扣款（現金流）' },
            ]}
          />
        )}
      </section>

      {kind === 'all' && (
        <section className="card">
          <div className="card-head"><h2>總計</h2><span className="muted small">{rangeLabel}</span></div>
          <TotalOverview income={R.income} expense={R.expense} invest={R.invest} onPick={(k) => (k === 'invest' ? setPick({ type: 'invest' }) : setKind(k))} />
        </section>
      )}

      <section className="card">
        <div className="card-head"><h2>{rangeLabel}</h2><span className="muted small">{R.days} 天 · {R.nExp + R.nInc} 筆</span></div>
        <div className="mode-sum">
          {showInc && <div><span className="muted small">收入 · {R.nInc} 筆</span><Money v={R.income} className="strong pos" /></div>}
          {showExp && <div><span className="muted small">{mode === 'spend' ? '支出' : '實際流出'} · {R.nExp} 筆</span><Money v={R.expense} className="strong" /></div>}
          {kind === 'all' && <div><span className="muted small">投資</span><Money v={R.invest} className="strong" /></div>}
          {kind === 'all' && <div><span className="muted small">結餘</span><Money v={R.net} sign className={`strong ${R.net >= 0 ? 'pos' : 'neg'}`} /></div>}
          {showExp && <div><span className="muted small">其中信用卡</span><Money v={R.card} /></div>}
        </div>
        <p className="hint">
          {mode === 'spend'
            ? '支出依刷卡／消費日期；分帳只算你自己的份額。投資（轉進證券戶或儲蓄帳戶）不算消費，但會從結餘扣掉；其他轉帳、還卡費、代墊與領現不計入。'
            : '信用卡消費改算在帳單扣款日，現金與銀行支出照日期；分帳只算你自己的份額。'}
        </p>
      </section>

      {unit === 'year' && (
        <section className="card">
          <div className="card-head"><h2>逐月趨勢</h2><span className="muted small">{year} 年 1–12 月</span></div>
          <TrendChart series={R.series} keys={keys} />
        </section>
      )}

      {unit === 'year' && (
        <section className="card list-card">
          <div className="card-head pad"><h2>逐月明細</h2><span className="muted small">點月份看細節</span></div>
          <div className="month-table">
            <div className="mt-row head small muted"><span>月份（NT$）</span>{showInc && <span>收入</span>}{showExp && <span>支出</span>}{kind === 'all' && <span>投資</span>}{kind === 'all' && <span>結餘</span>}</div>
            {R.series.filter((r) => r.income || r.expense || r.invest).map((r) => (
              <button
                key={r.key}
                className="mt-row"
                onClick={() => { setUnit('month'); setAnchor(`${r.key}-01`) }}
              >
                <span>{r.label}</span>
                {showInc && <Money prefix={false} v={r.income} className="pos" />}
                {showExp && <Money prefix={false} v={r.expense} />}
                {kind === 'all' && <Money prefix={false} v={r.invest} />}
                {kind === 'all' && <Money prefix={false} v={r.income - r.expense - r.invest} sign className={r.income - r.expense - r.invest >= 0 ? 'pos' : 'neg'} />}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>分類排行</h2>
          <span className="muted small">點每一項看明細</span>
        </div>
        <Segmented<ExpDim>
          value={dim}
          onChange={setDim}
          options={[
            { value: 'cat', label: '類別' },
            { value: 'project', label: '專案' },
            { value: 'account', label: '帳戶' },
          ]}
        />
        {kind === 'all' && (
          <TypeSplit
            income={incData}
            expense={expData}
            R={R}
            byGroup={byGroup}
            dim={dim}
            single={single}
            onChooseGroup={setByGroup}
            onPick={setPick}
          />
        )}
        {kind !== 'all' && showExp && (
          <div className="rank-block">
            <div className="rank-title">
              <b>支出{dim === 'cat' ? '' : `・${DIM_LABEL[dim]}`}</b>
              {dim === 'cat' && (
                <Segmented<'cat' | 'group'>
                  value={byGroup}
                  onChange={setByGroup}
                  options={[
                    { value: 'cat', label: '10 類' },
                    { value: 'group', label: '預算格' },
                  ]}
                />
              )}
            </div>
            {dim === 'cat' && byGroup === 'group'
              ? <GroupView R={R} center={single ? '本月支出' : '區間支出'} onPick={setPick} />
              : <Donut data={expData.cats} total={expData.total} center={single ? '本月支出' : '區間支出'} empty="這段期間沒有支出" onPick={(key) => setPick({ type: 'expense', key })} />}
            {R.invest !== 0 && (
              <button type="button" className="invest-note" onClick={() => setPick({ type: 'invest' })}>
                <span>📈 另外投資<span className="muted tiny">不算消費，已從結餘扣掉</span></span>
                <Money v={R.invest} className="strong" /><span className="chev-r">›</span>
              </button>
            )}
          </div>
        )}
        {kind !== 'all' && showInc && (
          <div className="rank-block">
            <div className="rank-title"><b>收入{dim === 'cat' ? '' : `・${DIM_LABEL[dim]}`}</b></div>
            {kind === 'income'
              ? <Donut data={incData.cats} total={incData.total} center="收入" empty="這段期間沒有收入" onPick={(key) => setPick({ type: 'income', key })} />
              : <RankBars data={incData.cats} color="#34C759" empty="這段期間沒有收入" onPick={(key) => setPick({ type: 'income', key })} />}
          </div>
        )}
      </section>

      {single && showExp && <BudgetFull month={month} />}

      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h2>淨資產趨勢</h2><span className="muted small">近 6 個月月底</span></div>
          <NetWorthChart data={hist} />
        </section>
        <section className="card">
          <div className="card-head">
            <h2>月收支</h2>
            <span className="legend-inline small"><i className="dot" style={{ background: '#34C759' }} />收入 <i className="dot" style={{ background: '#FF9F0A' }} />支出 <i className="dot" style={{ background: INVEST_COLOR }} />投資</span>
          </div>
          <IOChart data={hist} />
        </section>
      </div>

      <ProjectsCard onOpen={onOpenProject} />
      {pick && <RankDetail pick={pick} q={{ start, end, dim, mode }} label={rangeLabel} onClose={() => setPick(null)} onOpenTx={onOpenTx} />}

    </div>
  )
}

/** 排行點一項 → 這段期間的每一筆；先看子分類合計，點一筆可編輯 */
function RankDetail({ pick, q, label, onClose, onOpenTx }: { pick: Pick; q: { start: string; end: string; dim: ExpDim; mode: StatMode }; label: string; onClose: () => void; onOpenTx: (t: Tx) => void }) {
  const { state, hidden } = useStore()
  const inv = pick.type === 'invest'
  const list = useMemo(() => pick.type === 'invest'
    ? state.txs.filter((t) => t.date >= q.start && t.date <= q.end && investDelta(state, t) !== 0).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    : drillTxs(state, { ...q, ...pick }), [state, q, pick])
  const amt = (t: Tx) => (inv ? investDelta(state, t) : t.type === 'expense' ? myAmount(t) : t.amount)
  const accName = (id?: string) => state.accounts.find((a) => a.id === id)?.name ?? '帳戶'
  const total = list.reduce((x, t) => x + amt(t), 0)
  const subs = new Map<string, { v: number; n: number }>()
  for (const t of list) {
    const k = inv ? (amt(t) > 0 ? `存入 ${accName(t.toId)}` : `從 ${accName(t.fromId)} 轉出`) : q.dim === 'cat' ? t.sub || '未分子類' : `${catMeta(t.category).emoji} ${t.category ?? '其他'}`
    const r = subs.get(k) ?? { v: 0, n: 0 }
    subs.set(k, { v: r.v + amt(t), n: r.n + 1 })
  }
  const rows = [...subs].sort((a, b) => b[1].v - a[1].v)
  const cash = q.dim === 'cat' && q.mode === 'cash' && pick.type === 'expense'
  return (
    <Sheet open onClose={onClose} title={pick.type === 'invest' ? `📈 投資・${label}` : `${q.dim === 'cat' ? `${catMeta(pick.key).emoji} ` : ''}${pick.key}・${label}`}>
      <div className="gd-total">
        <span className="muted small">{pick.type === 'invest' ? '淨投入' : pick.type === 'expense' ? '支出' : '收入'}{pick.type !== 'invest' && pick.slot ? `・${BUCKET_META[pick.slot].label}` : ''}</span>
        <span className="num big">{money(total, hidden)}</span>
        <span className="muted tiny">{list.length} 筆</span>
      </div>
      {rows.length > 1 && (
        <div className="gd-cats">
          {rows.map(([k, r]) => (
            <div key={k} className="gd-cat">
              <span>{k}<span className="muted tiny"> × {r.n}</span></span>
              <span className="num">{money(r.v, hidden)}</span>
            </div>
          ))}
        </div>
      )}
      <h3 className="pref-h">明細</h3>
      <div className="tx-list">{list.map((t) => <TxRow key={t.id} t={t} showDate onClick={() => { onClose(); onOpenTx(t) }} />)}</div>
      <p className="muted tiny">{inv ? '轉進證券戶或儲蓄帳戶的錢，轉出來會扣回。銀行之間的轉帳不算。' : pick.type === 'expense' ? '分帳只算你自己的份額。' : ''}{cash ? '這裡依扣款日統計，列出的是刷卡日期。' : ''}點一筆可以修改。</p>
    </Sheet>
  )
}

type RS = ReturnType<typeof rangeStats>
/** 七格圓環＋可展開到各分類的列（只看支出；存錢進度在總覽的七格預算） */
function GroupView({ R, center, onPick }: { R: RS; center: string; onPick: (p: Pick) => void }) {
  const [open, setOpen] = useState<Slot | null>(null)
  const data = ([...BUCKETS, 'none'] as Slot[]).map((key) => ({ key, value: R.buckets[key] })).filter((d) => d.value > 0).sort((a, b) => b.value - a.value)
  const total = data.reduce((x, d) => x + d.value, 0)
  const meta = (k: string) => BUCKET_META[k as Slot] ?? catMeta(k)
  return (
    <>
      <Donut data={data} total={total} center={center} meta={meta} label={(k) => BUCKET_META[k as Slot]?.label ?? k} empty="這段期間沒有支出" />
      <div className="grp-drill">
        {data.map(({ key: k, value: v }) => (
          <div key={k} className="grp-drill-item">
            <button className={`total-row ${open === k ? 'on' : ''}`} onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k}>
              <span className="total-row-top">
                <span><b>{BUCKET_META[k].emoji} {BUCKET_META[k].label}</b> - <Money v={v} /></span>
                <span className="num muted">{Math.round((v / total) * 100)}%</span>
                <span className="muted">{open === k ? '▾' : '▸'}</span>
              </span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(v / total) * 100}%`, background: BUCKET_META[k].color, display: 'block' }} /></span>
            </button>
            {open === k && <div className="grp-sub"><RankBars data={R.bucketCats[k]} empty="這段期間沒有這類支出" onPick={(key) => onPick({ type: 'expense', key, slot: k })} /></div>}
          </div>
        ))}
      </div>
      <p className="muted tiny">哪一項放哪一格，可以到「設定 → 預算與歸類」調整。這裡只算支出，轉進證券戶或儲蓄帳戶的錢不算。</p>
    </>
  )
}

function ProjectsCard({ onOpen }: { onOpen: (p: string) => void }) {
  const { state } = useStore()
  const list = projectList(state)
  return (
    <section className="card list-card">
      <div className="card-head pad">
        <h2>專案花費</h2>
        <span className="muted small">記帳時填「專案標籤」即可彙整</span>
      </div>
      {list.length === 0 && <p className="empty">還沒有專案。記帳時在「專案標籤」輸入例如「2026 花蓮」，這裡就會出現整趟總花費。</p>}
      {list.map((p) => {
        const top = Object.entries(p.byCat).sort((a, b) => b[1] - a[1]).slice(0, 3)
        return (
          <button key={p.project} className="row" onClick={() => onOpen(p.project)}>
            <span className="tx-icon" style={{ background: '#0A84FF14' }}>🏷️</span>
            <span className="row-main">
              <span className="row-title">{p.project}</span>
              <span className="row-sub">
                {p.first.slice(5).replace('-', '/')}–{p.last.slice(5).replace('-', '/')} · {p.count} 筆 · {top.map(([k]) => catMeta(k).emoji + k).join('、')}
              </span>
            </span>
            <span className="hold-r">
              <Money v={p.expense} className="row-amt" />
              {p.income > 0 && <span className="muted tiny">收回 <Money v={p.income} /></span>}
            </span>
            <IconChevron className="chev" />
          </button>
        )
      })}
    </section>
  )
}


const TYPE_META: Record<string, { emoji: string; label: string; color: string }> = {
  income: { emoji: '💰', label: '收入', color: '#34C759' },
  expense: { emoji: '🧾', label: '支出', color: '#FF9F0A' },
  invest: { emoji: '📈', label: '投資', color: INVEST_COLOR },
}

/** 全部模式：收入與支出一個圓環（色塊），點哪一塊再展開該類的明細排行 */
function TypeSplit({ income, expense, R, byGroup, dim, single, onChooseGroup, onPick }: {
  onPick: (p: Pick) => void
  income: { cats: { key: string; value: number }[]; total: number }
  expense: { cats: { key: string; value: number }[]; total: number }
  R: RS; byGroup: 'cat' | 'group'; dim: ExpDim; single: boolean
  onChooseGroup: (v: 'cat' | 'group') => void
}) {
  const [open, setOpen] = useState<'income' | 'expense' | null>(null)
  /** 專案／帳戶維度直接展開明細，不用再點 */
  const isOpen = (k: 'income' | 'expense') => dim !== 'cat' || open === k
  const invest = Math.max(0, R.invest)
  const data = [
    { key: 'expense', value: expense.total },
    { key: 'invest', value: invest },
    { key: 'income', value: income.total },
  ].filter((d) => d.value > 0)
  const total = expense.total + income.total + invest
  const label = (k: string) => TYPE_META[k]?.label ?? k
  return (
    <>
      <Donut
        data={data}
        total={total}
        center={single ? '本月收支' : '區間收支'}
        meta={(k: string) => TYPE_META[k] ?? { emoji: '•', label: k, color: '#8E8E93' }}
        label={label}
        empty="這段期間沒有收支"
      />
      <div className="grp-drill">
        {invest > 0 && (
          <div className="grp-drill-item">
            <button className="total-row" onClick={() => onPick({ type: 'invest' })}>
              <span className="total-row-top">
                <span><b>📈 投資</b> - <Money v={invest} /></span>
                <span className="num muted">{Math.round((invest / total) * 100)}%</span>
                <span className="muted">›</span>
              </span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(invest / total) * 100}%`, background: INVEST_COLOR, display: 'block' }} /></span>
            </button>
          </div>
        )}
        {(['expense', 'income'] as const).map((k) => {
          const d = k === 'expense' ? expense : income
          const v = d.total
          return (
            <div key={k} className="grp-drill-item">
              <button className={`total-row ${isOpen(k) ? 'on' : ''}`} onClick={() => dim === 'cat' && setOpen(open === k ? null : k)} aria-expanded={isOpen(k)}>
                <span className="total-row-top">
                  <span><b>{TYPE_META[k].emoji} {TYPE_META[k].label}</b> - <Money v={v} /></span>
                  <span className="num muted">{total ? `${Math.round((v / total) * 100)}%` : ''}</span>
                  {dim === 'cat' && <span className="muted">{open === k ? '▾' : '▸'}</span>}
                </span>
                <span className="bar-track"><span className="bar-fill" style={{ width: `${total ? (v / total) * 100 : 0}%`, background: TYPE_META[k].color, display: 'block' }} /></span>
              </button>
              {isOpen(k) && (
                <div className="grp-sub">
                  {k === 'expense' && dim === 'cat' && (
                    <Segmented<'cat' | 'group'>
                      value={byGroup}
                      onChange={onChooseGroup}
                      options={[
                        { value: 'cat', label: '10 類' },
                        { value: 'group', label: '預算格' },
                      ]}
                    />
                  )}
                  {k === 'expense' && dim === 'cat' && byGroup === 'group'
                    ? <GroupView R={R} center={single ? '本月支出' : '區間支出'} onPick={onPick} />
                    : <RankBars data={d.cats} color={TYPE_META[k].color} empty={k === 'expense' ? '這段期間沒有支出' : '這段期間沒有收入'} onPick={(key) => onPick({ type: k, key })} />}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
