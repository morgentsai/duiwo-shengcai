import { useMemo, useState } from 'react'
import type { Bucket, BudgetCfg, CatDef, Slot, Tx } from '../types'
import { BUCKETS, BUCKET_META, DEFAULT_BUCKET_META, DEFAULT_PCT, SAVE_BUCKETS, catMeta } from '../types'
import { useStore } from '../store'
import { bucketOf, rollStart, withPlan, projectList, slotOfTx, bucketPct, bucketStatus, budgetLimits, budgetStatus, incomeEstimate, isSavingAcc, lastDayOfMonth, money, monthLabel, myAmount, quickKey, shiftMonth, thisMonth } from '../logic'
import type { BudgetLevel } from '../logic'
import { Segmented, Sheet } from './ui'
import { TxRow } from './TxRow'

type Row = { key: string; spent: number; limit: number; remain: number; ratio: number; level: BudgetLevel }

function Bar({ r }: { r: Row }) {
  return (
    <div className="bbar">
      <div className={`bbar-fill ${r.level}`} style={{ width: `${Math.min(100, r.ratio * 100)}%` }} />
    </div>
  )
}

function Remain({ r }: { r: Row }) {
  const { hidden } = useStore()
  if (!r.limit) return <span className="muted small">未設上限</span>
  return r.remain < 0
    ? <span className="b-remain over">超支 {money(-r.remain, hidden)}</span>
    : <span className={`b-remain ${r.level}`}>餘額 {money(r.remain, hidden)}</span>
}

function BudgetRow({ r, label, sub, onOpen }: { r: Row; label: string; sub?: boolean; onOpen?: () => void }) {
  const { hidden } = useStore()
  return (
    <div className={`brow ${sub ? 'sub' : ''} ${onOpen ? 'tappable' : ''}`} onClick={onOpen} role={onOpen ? 'button' : undefined} tabIndex={onOpen ? 0 : undefined}>
      <div className="brow-top">
        <span className="brow-name">{label}</span>
        <Remain r={r} />
      </div>
      {r.limit > 0 && <Bar r={r} />}
      <div className="brow-meta muted small">
        <span>已花 {money(r.spent, hidden)}{r.limit ? ` / 上限 ${money(r.limit, hidden)}` : ''}</span>
        {r.limit > 0 && <span className={`b-pct ${r.level}`}>{Math.floor(r.ratio * 100)}%</span>}
      </div>
    </div>
  )
}

function TotalBox({ st }: { st: ReturnType<typeof budgetStatus> }) {
  const { hidden } = useStore()
  const t = st.total
  if (!t.limit) return <p className="muted small">還沒設定上限。<a href="#settings/budget" className="link">到「設定 → 預算與歸類」設定</a>後，這裡會顯示餘額與每日可花。</p>
  return (
    <div className="btotal">
      <div className="btotal-nums">
        <div>
          <span className="muted small">{t.explicit ? '本月總上限餘額' : '各類上限合計餘額'}</span>
          <span className={`num big ${t.remain < 0 ? 'neg' : ''}`}>{t.remain < 0 ? `超支 ${money(-t.remain, hidden)}` : money(t.remain, hidden)}</span>
        </div>
        {st.perDay !== null && (
          <div className="right">
            <span className="muted small">本月剩餘每日可花</span>
            <span className={`num big ${t.level}`}>{money(st.perDay, hidden)}</span>
            <span className="muted tiny">剩 {st.daysLeft} 天</span>
          </div>
        )}
      </div>
      <Bar r={t} />
      <div className="brow-meta muted small">
        <span>已花 {money(t.spent, hidden)} / {money(t.limit, hidden)}</span>
        <span className={`b-pct ${t.level}`}>{Math.floor(t.ratio * 100)}%</span>
      </div>
    </div>
  )
}

type BRow = ReturnType<typeof bucketStatus>['rows'][number]

/** 7 格各一列。花的格子看餘額；存的格子（投資、人生目標）看還差多少 */
function BucketRow({ r, onOpen }: { r: BRow; onOpen: () => void }) {
  const { hidden } = useStore()
  const m = BUCKET_META[r.key]
  const saving = r.save && r.level !== 'over'
  const bar = saving ? `save ${r.done ? 'done' : ''}` : r.level
  const both = r.save && r.spent > 0 && r.saved !== 0
  return (
    <div className="brow tappable" onClick={onOpen} role="button" tabIndex={0}>
      <div className="brow-top">
        <span className="brow-name">{m.emoji} {m.label} <span className="muted tiny">{r.pct}%</span></span>
        {!r.limit
          ? <span className="muted small">沒有分配額度</span>
          : <span className={`b-remain ${bar}`}>
              {r.level === 'over' && r.remain < 0 ? `超支 ${money(-r.remain, hidden)}`
                : !r.save ? `${r.roll ? '還可用' : '餘額'} ${money(r.remain, hidden)}`
                : r.done ? '已達標' : `還差 ${money(r.remain, hidden)}`}
            </span>}
      </div>
      {r.limit > 0 && <div className="bbar"><div className={`bbar-fill ${bar}`} style={{ width: `${Math.min(100, r.ratio * 100)}%` }} /></div>}
      <div className="brow-meta muted small">
        <span>
          {both ? `已存 ${money(r.saved, hidden)}＋已花 ${money(r.spent, hidden)}` : r.save && !r.spent ? `已存 ${money(r.saved, hidden)}` : `已花 ${money(r.spent, hidden)}`}
          {r.limit > 0 && ` / ${r.save ? '目標' : r.carry ? '可用' : '上限'} ${money(r.limit, hidden)}`}
        </span>
        {r.limit > 0 && <span className={`b-pct ${bar}`}>{Math.floor(r.ratio * 100)}%</span>}
      </div>
      {r.carry > 0 && <span className="muted tiny">🐷 本月 {money(r.base, hidden)}＋之前存下 {money(r.carry, hidden)}</span>}
    </div>
  )
}

/** 點一格 → 本月明細：先看各分類合計，再看每一筆（點一筆可編輯） */
function BucketDetail({ k, month, onClose, onOpenTx }: { k: Bucket; month: string; onClose: () => void; onOpenTx?: (t: Tx) => void }) {
  const { state, hidden } = useStore()
  const { list, spent, saved, byCat } = useMemo(() => {
    const start = `${month}-01`, end = lastDayOfMonth(month)
    const acc = (id?: string) => state.accounts.find((a) => a.id === id)
    const list: Tx[] = []
    const cats: Record<string, { emoji: string; v: number; n: number }> = {}
    let spent = 0, saved = 0
    const add = (key: string, emoji: string, v: number) => { const r = (cats[key] ??= { emoji, v: 0, n: 0 }); r.v += v; r.n++ }
    for (const t of state.txs) {
      if (t.date < start || t.date > end) continue
      if (t.type === 'expense') {
        const c = t.category ?? '其他'
        if (slotOfTx(state, t) !== k) continue
        const v = myAmount(t)
        spent += v
        add(t.sub ? `${c}・${t.sub}` : c, catMeta(c).emoji, v)
        list.push(t)
      } else if ((k === 'invest' || k === 'goal') && t.type === 'transfer' && !t.trade) {
        const a = acc(t.toId), b = acc(t.fromId)
        if (isSavingAcc(a) === isSavingAcc(b)) continue
        const sv = isSavingAcc(a) ? a : b
        if ((sv?.kind === 'broker') !== (k === 'invest')) continue
        const v = sv === a ? t.amount : -t.amount
        saved += v
        add(`${v < 0 ? '從' : '存入'} ${sv?.name ?? '儲蓄'}${v < 0 ? ' 轉出' : ''}`, '🏦', v)
        list.push(t)
      }
    }
    list.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0))
    return { list, spent, saved, byCat: Object.entries(cats).sort((x, y) => y[1].v - x[1].v) }
  }, [state, k, month])
  const meta = BUCKET_META[k]
  const saveBucket = k === 'invest' || k === 'goal'
  return (
    <Sheet open onClose={onClose} title={`${meta.emoji} ${meta.label}・${monthLabel(month)}`}>
      <div className="gd-total">
        <span className="muted small">{!saveBucket ? '本月已花' : spent ? '本月存入＋花費' : '本月淨存入'}</span>
        <span className="num big">{money(spent + saved, hidden)}</span>
        <span className="muted tiny">{list.length} 筆</span>
      </div>
      {byCat.length > 0 && (
        <div className="gd-cats">
          {byCat.map(([c, r]) => (
            <div key={c} className="gd-cat">
              <span>{r.emoji} {c}<span className="muted tiny"> × {r.n}</span></span>
              <span className="num">{money(r.v, hidden)}</span>
            </div>
          ))}
        </div>
      )}
      <h3 className="pref-h">明細</h3>
      {list.length
        ? <div className="tx-list">{list.map((t) => <TxRow key={t.id} t={t} showDate onClick={onOpenTx ? () => { onClose(); onOpenTx(t) } : undefined} />)}</div>
        : <p className="muted small">這個月這一格還沒有紀錄。</p>}
      <p className="muted tiny">
        {k === 'invest' ? '轉進證券戶的錢會算在這裡。' : k === 'goal' ? '轉進儲蓄帳戶的錢會算在這裡。' : '分帳只算你自己的份額。'}
        放錯格了？到 <a className="link" href="#settings/budget" onClick={onClose}>設定 → 預算與歸類</a> 調整。
      </p>
    </Sheet>
  )
}

function BucketStrip({ pct }: { pct: Record<Bucket, number> }) {
  return <div className="bucket-strip" aria-hidden="true">{BUCKETS.filter((k) => pct[k] > 0).map((k) => <i key={k} style={{ flexGrow: pct[k], background: BUCKET_META[k].color }} />)}</div>
}

/** 總覽：7 格預算 */
export function BucketCard({ onOpenTx }: { onOpenTx?: (t: Tx) => void } = {}) {
  const { state, hidden } = useStore()
  const st = useMemo(() => bucketStatus(state, thisMonth()), [state])
  const [open, setOpen] = useState<Bucket | null>(null)
  return (
    <section className="card budget-mini" id="group-card">
      <div className="card-head">
        <h2>七格預算</h2>
        <a className="link" href="#settings/budget">設定 ›</a>
      </div>
      {st.income > 0
        ? <p className="muted small bucket-inc">每月收入 {money(st.income, hidden)}，依比例分成 7 格</p>
        : <p className="muted small bucket-inc">還沒有每月收入，<a href="#settings/budget" className="link">到設定填一下</a>，就會算出每格額度。</p>}
      <BucketStrip pct={bucketPct(state)} />
      <div className="brows">
        {st.rows.map((r) => <BucketRow key={r.key} r={r} onOpen={() => setOpen(r.key)} />)}
      </div>
      <p className="muted tiny gd-hint">點各格可看本月明細</p>
      {open && <BucketDetail k={open} month={thisMonth()} onClose={() => setOpen(null)} onOpenTx={onOpenTx} />}
    </section>
  )
}

const PCT_PRESETS: { label: string; pct: Record<Bucket, number> }[] = [
  { label: '我的微調版', pct: DEFAULT_PCT },
  { label: '原始比例', pct: { fixed: 30, life: 20, family: 5, invest: 20, goal: 15, growth: 5, joy: 5 } },
]

/** 設定：每月收入與 7 格比例（合計要 100% 才能儲存） */
export function BucketPctSettings() {
  const { state, setBudgetCfg, flash, hidden } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const est = incomeEstimate(state)
  const num = (v: string) => Math.max(0, Math.round(Number(v.replace(/[^\d]/g, '')) || 0))
  const toStr = (p: Record<Bucket, number>) => Object.fromEntries(BUCKETS.map((k) => [k, String(p[k])])) as Record<Bucket, string>
  const [draft, setDraft] = useState(() => toStr(bucketPct(state)))
  const [income, setIncome] = useState(cfg.incomeEst ? String(cfg.incomeEst) : '')
  const pct = Object.fromEntries(BUCKETS.map((k) => [k, num(draft[k])])) as Record<Bucket, number>
  const total = BUCKETS.reduce((x, k) => x + pct[k], 0)
  const inc = num(income) || est.auto
  const save = () => {
    setBudgetCfg(withPlan(state, pct, num(income) || undefined))
    flash('已儲存七格比例')
  }
  return (
    <section className="card prefs-card">
      <div className="card-head"><h2>七格比例</h2></div>
      <div className="limit-row total">
        <span className="limit-name">💰 每月收入</span>
        <input inputMode="numeric" value={income} placeholder={est.auto ? est.auto.toLocaleString() : '輸入'} onChange={(e) => setIncome(e.target.value)} aria-label="每月收入" />
      </div>
      <p className="muted tiny">留空就用{est.basis}{est.auto ? ` ${money(est.auto, hidden)}` : ''}。</p>
      <BucketStrip pct={pct} />
      <div className="limit-list">
        {BUCKETS.map((k) => (
          <label key={k} className="limit-row">
            <span className="limit-name">{BUCKET_META[k].emoji} {BUCKET_META[k].label}<span className="muted tiny"> {money(Math.round((inc * pct[k]) / 100), hidden)}</span></span>
            <input className="pct-in" inputMode="numeric" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-label={`${BUCKET_META[k].label} 比例`} />
            <span className="muted small">%</span>
          </label>
        ))}
      </div>
      <p className={`small ${total === 100 ? 'muted' : 'neg'}`}>合計 {total}%{total === 100 ? '' : total < 100 ? `，還差 ${100 - total}%` : `，多了 ${total - 100}%`}</p>
      <div className="jar-actions">
        <button className="btn small primary" disabled={total !== 100} onClick={save}>儲存</button>
        {PCT_PRESETS.map((p) => <button key={p.label} className="btn small ghost" onClick={() => setDraft(toStr(p.pct))}>帶入{p.label}</button>)}
      </div>
    </section>
  )
}

/** 設定：哪幾格沒花完要存到下個月 */
export function BucketRollSettings() {
  const { state, setBudgetCfg } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  return (
    <section className="card prefs-card" id="bucket-roll">
      <div className="card-head"><h2>🐷 存錢筒</h2></div>
      <p className="muted small">打開的格子，這個月沒花完的額度會存到下個月，可以存幾個月再買大一點的東西。超支不會變成欠款，下個月從 0 重新存。</p>
      <div className="limit-list">
        {BUCKETS.filter((k) => !SAVE_BUCKETS.includes(k)).map((k) => {
          const from = rollStart(state, k)
          return (
            <label key={k} className="limit-row">
              <span className="limit-name">{BUCKET_META[k].emoji} {BUCKET_META[k].label}{from && <span className="muted tiny bmap-diff">從 {monthLabel(from)}開始存</span>}</span>
              <input type="checkbox" className="switch" checked={!!from} onChange={(e) => setBudgetCfg({ ...cfg, roll: { ...(cfg.roll ?? {}), [k]: e.target.checked ? thisMonth() : '' } })} aria-label={`${BUCKET_META[k].label} 存錢筒`} />
            </label>
          )
        })}
      </div>
      <p className="muted tiny">這裡存的是額度，錢還在你原本的帳戶裡，不會產生轉帳。</p>
    </section>
  )
}

/** 設定：7 格的名稱與圖示（留空＝用預設） */
export function BucketNameSettings() {
  const { state, setBudgetCfg, flash } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const now = () => Object.fromEntries(BUCKETS.map((k) => [k, { emoji: BUCKET_META[k].emoji, label: BUCKET_META[k].label }])) as Record<Bucket, { emoji: string; label: string }>
  const [draft, setDraft] = useState(now)
  const labels = BUCKETS.map((k) => draft[k].label.trim() || DEFAULT_BUCKET_META[k].label)
  const dup = labels.find((l, i) => labels.indexOf(l) !== i)
  const save = () => {
    const names: NonNullable<BudgetCfg['names']> = {}
    for (const k of BUCKETS) {
      const d = DEFAULT_BUCKET_META[k], label = draft[k].label.trim(), emoji = draft[k].emoji.trim()
      const n = { ...(label && label !== d.label ? { label } : {}), ...(emoji && emoji !== d.emoji ? { emoji } : {}) }
      if (Object.keys(n).length) names[k] = n
    }
    setBudgetCfg({ ...cfg, names })
    setDraft(Object.fromEntries(BUCKETS.map((k, i) => [k, { emoji: draft[k].emoji.trim() || DEFAULT_BUCKET_META[k].emoji, label: labels[i] }])) as typeof draft)
    flash('已儲存七格名稱')
  }
  const edit = (k: Bucket, p: { emoji?: string; label?: string }) => setDraft({ ...draft, [k]: { ...draft[k], ...p } })
  return (
    <section className="card prefs-card" id="bucket-names">
      <div className="card-head"><h2>七格名稱</h2></div>
      <p className="muted small">左邊是圖示，右邊是名稱。只換顯示的名字，歸類、比例和紀錄都不會變。</p>
      <div className="limit-list">
        {BUCKETS.map((k) => (
          <div key={k} className="limit-row">
            <input className="bname-emoji" value={draft[k].emoji} placeholder={DEFAULT_BUCKET_META[k].emoji} maxLength={12} onChange={(e) => edit(k, { emoji: e.target.value })} aria-label={`${DEFAULT_BUCKET_META[k].label} 圖示`} />
            <input className="bname-label" value={draft[k].label} placeholder={DEFAULT_BUCKET_META[k].label} maxLength={8} onChange={(e) => edit(k, { label: e.target.value })} aria-label={`${DEFAULT_BUCKET_META[k].label} 名稱`} />
          </div>
        ))}
      </div>
      {dup && <p className="small neg">「{dup}」重複了，請換一個名字。</p>}
      <div className="jar-actions">
        <button className="btn small primary" disabled={!!dup} onClick={save}>儲存名稱</button>
        <button className="btn small ghost" onClick={() => setDraft(Object.fromEntries(BUCKETS.map((k) => [k, { emoji: DEFAULT_BUCKET_META[k].emoji, label: DEFAULT_BUCKET_META[k].label }])) as typeof draft)}>帶入預設名稱</button>
      </div>
    </section>
  )
}

export function BucketSelect({ value, onChange, label }: { value: Slot; onChange: (v: Slot) => void; label: string }) {
  return (
    <select className="bucket-select" style={{ borderColor: BUCKET_META[value].color }} value={value} onChange={(e) => onChange(e.target.value as Slot)} aria-label={`${label} 放在哪一格`}>
      {([...BUCKETS, 'none'] as Slot[]).map((k) => <option key={k} value={k}>{BUCKET_META[k].emoji} {BUCKET_META[k].label}</option>)}
    </select>
  )
}

/** 設定：每個分類／子分類放在哪一格 */
export function BucketMapSettings() {
  const { state, expCats, setBucket } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  // 整個分類（含所有子分類）都不列入的，收到最下面
  const isOut = (c: CatDef) => bucketOf(state.bucketMap, c.key) === 'none' && c.subs.every((sb) => bucketOf(state.bucketMap, c.key, sb) === 'none')
  const out = expCats.filter(isOut)
  const row = (c: CatDef) => {
    const g = bucketOf(state.bucketMap, c.key)
    const diff = c.subs.filter((sb) => bucketOf(state.bucketMap, c.key, sb) !== g).length
    const on = open === c.key
    return (
      <div key={c.key} className="bmap">
        <div className="limit-row">
          <button className="limit-name bmap-name" disabled={!c.subs.length} onClick={() => setOpen(on ? null : c.key)} aria-expanded={on}>
            {c.emoji} {c.key}{c.subs.length > 0 && <span className="muted"> {on ? '▾' : '▸'}</span>}
            {diff > 0 && <span className="muted tiny bmap-diff">{diff} 個子分類放別格</span>}
          </button>
          <BucketSelect value={g} onChange={(v) => setBucket(`${c.key}|*`, v)} label={c.key} />
        </div>
        {on && c.subs.map((sb) => (
          <div key={sb} className="limit-row bmap-sub">
            <span className="limit-name">└ {sb}</span>
            <BucketSelect value={bucketOf(state.bucketMap, c.key, sb)} onChange={(v) => setBucket(`${c.key}|${sb}`, v)} label={`${c.key} ${sb}`} />
          </div>
        ))}
      </div>
    )
  }
  return (
    <section className="card prefs-card" id="bucket-map">
      <div className="card-head"><h2>每一項放哪一格</h2></div>
      <p className="muted small">右邊選單是整個分類放哪一格；點分類名稱可以展開，個別調整子分類。改了馬上生效，以前的紀錄也會重算。不需要算進預算的，選「🚫 不列入預算」。</p>
      <div className="limit-list">
        {expCats.filter((c) => !isOut(c)).map(row)}
      </div>
      {out.length > 0 && (
        <details className="bmap-out">
          <summary>🚫 不列入預算（{out.length}）<span className="muted tiny"> {out.map((c) => c.key).join('、')}</span></summary>
          <div className="limit-list">{out.map(row)}</div>
          <p className="muted tiny">這些分類的花費不佔七格額度，但仍會算進總支出。</p>
        </details>
      )}
      <p className="muted tiny">轉進證券戶的錢固定算「{BUCKET_META.invest.label}」，轉進儲蓄帳戶的錢固定算「{BUCKET_META.goal.label}」。</p>
    </section>
  )
}

/** 設定：有專案標籤的旅行或活動，整趟放在同一格 */
export function ProjectSlotSettings() {
  const { state, setProjectSlot, hidden } = useStore()
  const list = projectList(state).filter((p) => p.expense > 0)
  if (!list.length) return null
  return (
    <section className="card prefs-card" id="project-slots">
      <div className="card-head"><h2>整趟旅行放哪一格</h2></div>
      <p className="muted small">有專案標籤的花費，可以整趟指定一格。小旅行不用設；出國這種大旅行，選「{BUCKET_META.goal.emoji} {BUCKET_META.goal.label}」。</p>
      <div className="limit-list">
        {list.map((p) => {
          const v = state.projectMap?.[p.project]
          return (
            <div key={p.project} className="limit-row">
              <span className="limit-name">🏷️ {p.project}<span className="muted tiny bmap-diff">{p.first.slice(0, 7).replace('-', '/')}・{money(p.expense, hidden)}</span></span>
              <select className="bucket-select" style={v ? { borderColor: BUCKET_META[v].color } : undefined} value={v ?? ''} onChange={(e) => setProjectSlot(p.project, (e.target.value || undefined) as Slot | undefined)} aria-label={`專案 ${p.project} 放在哪一格`}>
                <option value="">依各筆分類</option>
                {([...BUCKETS, 'none'] as Slot[]).map((k) => <option key={k} value={k}>{BUCKET_META[k].emoji} {BUCKET_META[k].label}</option>)}
              </select>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/** 總覽：精簡版 */
export function BudgetMini({ onMore }: { onMore: () => void }) {
  const { state } = useStore()
  const st = useMemo(() => budgetStatus(state, thisMonth()), [state])
  const top = st.cats.filter((r) => r.limit > 0).sort((a, b) => b.ratio - a.ratio).slice(0, 4)
  return (
    <section className="card budget-mini">
      <div className="card-head">
        <h2>本月花費上限</h2>
        <button className="link" onClick={onMore}>全部分類 ›</button>
      </div>
      <TotalBox st={st} />
      {top.map((r) => <BudgetRow key={r.key} r={r} label={`${catMeta(r.key).emoji} ${r.key}`} />)}
    </section>
  )
}

/** 分析頁：完整版 */
export function BudgetFull({ month }: { month: string }) {
  const { state } = useStore()
  const st = useMemo(() => budgetStatus(state, month), [state, month])
  const withLimit = st.cats.filter((r) => r.limit > 0).sort((a, b) => b.ratio - a.ratio)
  const noLimit = st.cats.filter((r) => !r.limit && r.spent > 0)
  return (
    <section className="card budget-full" id="budget-full">
      <div className="card-head">
        <h2>各類別花費上限</h2>
        <a className="link small" href="#settings/budget">{monthLabel(month)}{st.overridden ? '・單月調整' : ''} · 設定 ›</a>
      </div>
      <TotalBox st={st} />
      <div className="brows">
        {withLimit.map((r) => (
          <div key={r.key}>
            <BudgetRow r={r} label={`${catMeta(r.key).emoji} ${r.key}`} />
            {st.subs.filter((x) => x.key.startsWith(`${r.key}|`)).map((x) => <BudgetRow key={x.key} r={x} label={`└ ${x.key.split('|')[1]}`} sub />)}
          </div>
        ))}
        {noLimit.map((r) => <BudgetRow key={r.key} r={r} label={`${catMeta(r.key).emoji} ${r.key}`} />)}
      </div>
      <p className="muted tiny">綠色＜80%、黃色 80–100%、紅色＝超支。轉帳、繳卡費、投資都不算花費。</p>
    </section>
  )
}

/** 設定：每月花費上限 */
export function BudgetSettings({ standalone }: { standalone?: boolean } = {}) {
  const { state, setBudget, setBudgetCfg, expCats, flash, hidden } = useStore()
  const cur = thisMonth()
  const [openState, setOpen] = useState(false)
  const open = standalone || openState
  const [scope, setScope] = useState<'all' | 'month'>('all')
  const [month, setMonth] = useState(cur)
  const [subKey, setSubKey] = useState('')
  const [subAmt, setSubAmt] = useState('')
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const ov = cfg.overrides?.[month] ?? {}
  const eff = budgetLimits(state, month)
  const num = (v: string) => Math.max(0, Math.round(Number(v.replace(/[^\d]/g, '')) || 0))

  const setOv = (patch: { cats?: Record<string, number>; total?: number | null }) => {
    const cur0 = cfg.overrides?.[month] ?? {}
    const next: { cats?: Record<string, number>; total?: number } = { ...cur0, ...(patch.cats ? { cats: patch.cats } : {}) }
    if (patch.total === null) delete next.total
    else if (patch.total !== undefined) next.total = patch.total
    const overrides = { ...(cfg.overrides ?? {}), [month]: next }
    if (!Object.keys(next.cats ?? {}).length && next.total === undefined) delete overrides[month]
    setBudgetCfg({ ...cfg, overrides })
  }
  const catVal = (k: string) => (scope === 'all' ? state.budgets[k] || '' : ov.cats?.[k] ?? '')
  const onCat = (k: string, v: string) => {
    if (scope === 'all') return setBudget(k, num(v))
    const cats = { ...(ov.cats ?? {}) }
    if (v.trim() === '') delete cats[k]
    else cats[k] = num(v)
    setOv({ cats })
  }
  const totalVal = scope === 'all' ? cfg.total || '' : ov.total ?? ''
  const onTotal = (v: string) => (scope === 'all' ? setBudgetCfg({ ...cfg, total: num(v) }) : setOv({ total: v.trim() === '' ? null : num(v) }))
  const subs = Object.entries(cfg.subs ?? {})
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(cur, i - 2))

  return (
    <section className="card prefs-card" id="budget-settings">
      {!standalone && (
        <button className="card-head as-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        <h2>每月花費上限</h2>
        <span className="muted small">{open ? '收合' : '各分類上限、總上限、單月調整 ›'}</span>
      </button>
      )}
      {open && (
        <div className="prefs">
          <Segmented<'all' | 'month'>
            value={scope}
            onChange={setScope}
            options={[
              { value: 'all', label: '每個月都套用' },
              { value: 'month', label: '只調整某個月' },
            ]}
          />
          {scope === 'all' && <h3 className="pref-h">各分類上限</h3>}
          {scope === 'month' && (
            <div className="month-pick">
              <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="要調整的月份">
                {months.map((m) => <option key={m} value={m}>{monthLabel(m)}{cfg.overrides?.[m] ? '（已調整）' : ''}</option>)}
              </select>
              {cfg.overrides?.[month] && (
                <button className="btn small ghost" onClick={() => { const o = { ...(cfg.overrides ?? {}) }; delete o[month]; setBudgetCfg({ ...cfg, overrides: o }); flash(`${monthLabel(month)} 已改回每月預設`) }}>改回每月預設</button>
              )}
            </div>
          )}
          <p className="muted tiny">{scope === 'all' ? '空白＝不設上限。這組上限每個月自動套用。' : `空白＝沿用每月預設（灰字）。只影響 ${monthLabel(month)}。`}</p>

          <label className="limit-row total">
            <span className="limit-name">💰 每月總上限（選填）</span>
            <input inputMode="numeric" value={totalVal === '' ? '' : String(totalVal)} placeholder={scope === 'month' && cfg.total ? `沿用 ${cfg.total.toLocaleString()}` : '不限'} onChange={(e) => onTotal(e.target.value)} aria-label="每月總上限" />
          </label>
          <div className="limit-list">
            {expCats.map((c) => (
              <label key={c.key} className="limit-row">
                <span className="limit-name">{c.emoji} {c.key}</span>
                <input
                  inputMode="numeric"
                  value={catVal(c.key) === '' ? '' : String(catVal(c.key))}
                  placeholder={scope === 'month' && state.budgets[c.key] ? `沿用 ${state.budgets[c.key].toLocaleString()}` : '不限'}
                  onChange={(e) => onCat(c.key, e.target.value)}
                  aria-label={`${c.key} 每月上限`}
                />
              </label>
            ))}
          </div>
          <p className="muted small">本月實際生效合計：{money(Object.values(eff.cats).reduce((x, y) => x + y, 0), hidden)}{eff.total ? `；總上限 ${money(eff.total, hidden)}` : ''}</p>

          <h3 className="pref-h">子分類上限（選填，每月套用）</h3>
          {subs.map(([k, v]) => (
            <label key={k} className="limit-row">
              <span className="limit-name">{catMeta(k.split('|')[0]).emoji} {k.split('|')[0]}・{k.split('|')[1]}</span>
              <input inputMode="numeric" value={String(v)} onChange={(e) => setBudgetCfg({ ...cfg, subs: { ...(cfg.subs ?? {}), [k]: num(e.target.value) } })} aria-label={`${k} 上限`} />
              <button className="icon-btn sm" aria-label="移除" onClick={() => { const n = { ...(cfg.subs ?? {}) }; delete n[k]; setBudgetCfg({ ...cfg, subs: n }) }}>✕</button>
            </label>
          ))}
          <div className="qp-add">
            <select value={subKey} onChange={(e) => setSubKey(e.target.value)} aria-label="選擇子分類">
              <option value="">＋ 選擇子分類…</option>
              {expCats.filter((c) => c.subs.length).map((c) => (
                <optgroup key={c.key} label={`${c.emoji} ${c.key}`}>
                  {c.subs.map((s) => <option key={s} value={quickKey(c.key, s)} disabled={!!cfg.subs?.[quickKey(c.key, s)]}>{s}</option>)}
                </optgroup>
              ))}
            </select>
            <input className="sub-amt" inputMode="numeric" placeholder="上限" value={subAmt} onChange={(e) => setSubAmt(e.target.value)} aria-label="子分類上限金額" />
            <button className="btn small primary" disabled={!subKey || !num(subAmt)} onClick={() => { setBudgetCfg({ ...cfg, subs: { ...(cfg.subs ?? {}), [subKey]: num(subAmt) } }); setSubKey(''); setSubAmt('') }}>加入</button>
          </div>
        </div>
      )}
    </section>
  )
}
