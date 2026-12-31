import { useMemo, useState } from 'react'
import type { Bucket, BudgetCfg, CatDef, Slot, Tx } from '../types'
import { BUCKETS, BUCKET_META, DEFAULT_BUCKET_META, DEFAULT_PCT, catMeta } from '../types'
import { useStore } from '../store'
import { foldPct, isSaveBucket, jarDeposits, moveBucket, saveSources, projectList, removeBucket, resolveSlot, restoreBucket, saveSlot, slotOfCat, visibleBuckets, slotOfTx, bucketPct, bucketStatus, budgetLimits, budgetStatus, incomeEstimate, isSavingAcc, lastDayOfMonth, money, monthLabel, myAmount, quickKey, shiftMonth, thisMonth } from '../logic'
import type { BudgetLevel } from '../logic'
import { Field, Segmented, Sheet } from './ui'
import { IconChevron } from './icons'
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

/** 7 格各一列。花的格子看餘額；存的格子看還差多少 */
function BucketRow({ r, onOpen }: { r: BRow; onOpen: () => void }) {
  const { hidden } = useStore()
  const m = BUCKET_META[r.key]
  const bar = r.save ? `save ${r.done ? 'done' : ''}` : r.level
  return (
    <div className="brow tappable" onClick={onOpen} role="button" tabIndex={0}>
      <div className="brow-top">
        <span className="brow-name">{m.emoji} {m.label} <span className="muted tiny">{r.pct}%</span></span>
        {!r.limit
          ? <span className="muted small">沒有分配額度</span>
          : <span className={`b-remain ${bar}`}>
              {r.level === 'over' && r.remain < 0 ? `超支 ${money(-r.remain, hidden)}`
                : !r.save ? `餘額 ${money(r.remain, hidden)}`
                : r.done ? '已達標' : `還差 ${money(r.remain, hidden)}`}
            </span>}
      </div>
      {r.limit > 0 && <div className="bbar"><div className={`bbar-fill ${bar}`} style={{ width: `${Math.min(100, r.ratio * 100)}%` }} /></div>}
      <div className="brow-meta muted small">
        <span>
          {r.save ? `已存 ${money(r.saved, hidden)}` : `已花 ${money(r.spent, hidden)}`}
          {r.limit > 0 && ` / ${r.save ? '目標' : '上限'} ${money(r.limit, hidden)}`}
          {r.save && r.spent > 0 && `・另有花費 ${money(r.spent, hidden)}`}
        </span>
        {r.limit > 0 && <span className={`b-pct ${bar}`}>{Math.floor(r.ratio * 100)}%</span>}
      </div>
    </div>
  )
}

/** 點一格 → 本月明細：先看各分類合計，再看每一筆（點一筆可編輯） */
function BucketDetail({ k, month, onClose, onOpenTx }: { k: Bucket; month: string; onClose: () => void; onOpenTx?: (t: Tx) => void }) {
  const { state, hidden } = useStore()
  const saveBucket = isSaveBucket(state.budgetCfg, k)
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
      } else if (saveBucket && t.type === 'transfer' && !t.trade) {
        const a = acc(t.toId), b = acc(t.fromId)
        if (isSavingAcc(a) === isSavingAcc(b)) continue
        const sv = isSavingAcc(a) ? a : b
        if (saveSlot(state.budgetCfg, sv?.kind === 'broker' ? 'broker' : 'savings') !== k) continue
        const v = sv === a ? t.amount : -t.amount
        saved += v
        add(`${v < 0 ? '從' : '存入'} ${sv?.name ?? '儲蓄'}${v < 0 ? ' 轉出' : ''}`, '🏦', v)
        list.push(t)
      }
    }
    if (saveBucket) for (const e of jarDeposits(state, start, end)) {
      if (saveSlot(state.budgetCfg, `jar:${e.jarId}`) !== k) continue
      const j = state.jars?.find((x) => x.id === e.jarId)
      saved += e.amount
      add(`撲滿・${j?.name ?? ''}`, j?.emoji ?? '🐷', e.amount)
    }
    list.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0))
    return { list, spent, saved, byCat: Object.entries(cats).sort((x, y) => y[1].v - x[1].v) }
  }, [state, k, month, saveBucket])
  const meta = BUCKET_META[k]
  return (
    <Sheet open onClose={onClose} title={`${meta.emoji} ${meta.label}・${monthLabel(month)}`}>
      <div className="gd-total">
        <span className="muted small">{saveBucket ? '本月存入' : '本月已花'}</span>
        <span className="num big">{money(saveBucket ? saved : spent, hidden)}</span>
        <span className="muted tiny">{saveBucket && spent > 0 ? `另有花費 ${money(spent, hidden)}` : `${byCat.reduce((x, [, r]) => x + r.n, 0)} 筆`}</span>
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
        : <p className="muted small">{byCat.length ? '撲滿的存入紀錄在「資產 → 撲滿」。' : '這個月這一格還沒有紀錄。'}</p>}
      <p className="muted tiny">
        {saveBucket ? '哪些存款算在這裡，可以在設定點這一格來選。' : '分帳只算你自己的份額。'}
        放錯格了？到 <a className="link" href="#settings/budget" onClick={onClose}>設定 → 預算與歸類</a> 調整。
      </p>
    </Sheet>
  )
}

function BucketStrip({ pct }: { pct: Record<Bucket, number> }) {
  const { state } = useStore()
  const keys = visibleBuckets(state.budgetCfg)
  return <div className="bucket-strip" aria-hidden="true">{keys.filter((k) => pct[k] > 0).map((k) => <i key={k} style={{ flexGrow: pct[k], background: BUCKET_META[k].color }} />)}</div>
}

/** 總覽：7 格預算 */
export function BucketCard({ onOpenTx }: { onOpenTx?: (t: Tx) => void } = {}) {
  const { state, hidden } = useStore()
  const st = useMemo(() => bucketStatus(state, thisMonth()), [state])
  const [open, setOpen] = useState<Bucket | null>(null)
  return (
    <section className="card budget-mini" id="group-card">
      <div className="card-head">
        <h2>預算分配</h2>
        <a className="link" href="#settings/budget">設定 ›</a>
      </div>
      {st.income > 0
        ? <p className="muted small bucket-inc">每月收入 {money(st.income, hidden)}，依比例分成 {st.rows.length} 格</p>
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
  const { state } = useStore()
  // 排序、刪除、加回格子後重新帶入比例
  return <PctForm key={JSON.stringify([visibleBuckets(state.budgetCfg), bucketPct(state)])} />
}
function PctForm() {
  const { state, setBudgetCfg, flash, hidden } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const est = incomeEstimate(state)
  const num = (v: string) => Math.max(0, Math.round(Number(v.replace(/[^\d]/g, '')) || 0))
  const toStr = (p: Record<Bucket, number>) => Object.fromEntries(BUCKETS.map((k) => [k, String(p[k])])) as Record<Bucket, string>
  const [draft, setDraft] = useState(() => toStr(bucketPct(state)))
  const [income, setIncome] = useState(cfg.incomeEst ? String(cfg.incomeEst) : '')
  const pct = Object.fromEntries(BUCKETS.map((k) => [k, num(draft[k])])) as Record<Bucket, number>
  const keys = visibleBuckets(cfg)
  const total = keys.reduce((x, k) => x + pct[k], 0)
  const inc = num(income) || est.auto
  const save = () => {
    setBudgetCfg({ ...cfg, pct, incomeEst: num(income) || undefined })
    flash('已儲存分配比例')
  }
  return (
    <section className="card prefs-card">
      <div className="card-head"><h2>分配比例</h2></div>
      <div className="limit-row total">
        <span className="limit-name">💰 每月收入</span>
        <input inputMode="numeric" value={income} placeholder={est.auto ? est.auto.toLocaleString() : '輸入'} onChange={(e) => setIncome(e.target.value)} aria-label="每月收入" />
      </div>
      <p className="muted tiny">留空就用{est.basis}{est.auto ? ` ${money(est.auto, hidden)}` : ''}。</p>
      <BucketStrip pct={pct} />
      <div className="limit-list">
        {keys.map((k) => (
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
        {PCT_PRESETS.map((p) => <button key={p.label} className="btn small ghost" onClick={() => setDraft(toStr(foldPct(cfg, p.pct)))}>帶入{p.label}</button>)}
      </div>
    </section>
  )
}

/** 設定：格子清單。點一格編輯圖示、名稱、花費／存錢；右上切換排序 */
export function BucketNameSettings() {
  const { state, setBudgetCfg, flash } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const keys = visibleBuckets(cfg)
  const gone = BUCKETS.filter((k) => cfg.removed?.[k])
  const pct = bucketPct(state)
  const src = saveSources(state)
  const [edit, setEdit] = useState<Bucket | null>(null)
  const [del, setDel] = useState<Bucket | null>(null)
  const [sorting, setSorting] = useState(false)
  const restore = (k: Bucket) => {
    const next = restoreBucket(cfg, k)
    setBudgetCfg(next)
    flash(next.pct?.[k] ? `已加回「${BUCKET_META[k].label}」` : `已加回「${BUCKET_META[k].label}」，請到「分配比例」給它額度`)
  }
  const sub = (k: Bucket) => {
    if (!isSaveBucket(cfg, k)) return '花費'
    const from = src.filter((a) => saveSlot(cfg, a.key) === k).map((a) => a.label)
    return from.length ? `存錢・${from.join('、')}` : '存錢・還沒選哪些存款算在這裡'
  }
  return (
    <section className="card prefs-card" id="bucket-names">
      <div className="card-head">
        <h2>我的格子</h2>
        <button type="button" className="sort-toggle" onClick={() => setSorting(!sorting)}>{sorting ? '完成' : '調整順序'}</button>
      </div>
      <div className="bk-list">
        {keys.map((k, i) => {
          const m = BUCKET_META[k]
          const body = (
            <>
              <span className="bk-icon" style={{ background: `${m.color}2e` }}>{m.emoji}</span>
              <span className="bk-text"><b>{m.label}</b><span className="muted tiny">{sub(k)}</span></span>
            </>
          )
          return sorting ? (
            <div key={k} className="bk-row">
              {body}
              <span className="sort-btns">
                <button type="button" className="icon-btn" disabled={i === 0} onClick={() => setBudgetCfg(moveBucket(cfg, k, -1))} aria-label={`${m.label} 上移`}>↑</button>
                <button type="button" className="icon-btn" disabled={i === keys.length - 1} onClick={() => setBudgetCfg(moveBucket(cfg, k, 1))} aria-label={`${m.label} 下移`}>↓</button>
              </span>
            </div>
          ) : (
            <button key={k} type="button" className="bk-row" onClick={() => setEdit(k)} aria-label={`編輯 ${m.label}`}>
              {body}
              <span className="bk-pct">{pct[k]}%</span>
              <IconChevron className="chev" size={16} />
            </button>
          )
        })}
      </div>
      {gone.length > 0 && (
        <div className="bk-gone">
          <span className="muted tiny">已刪除，點一下加回來</span>
          <div className="bk-chips">
            {gone.map((k) => <button key={k} className="chip" onClick={() => restore(k)}>＋ {BUCKET_META[k].emoji} {BUCKET_META[k].label}</button>)}
          </div>
        </div>
      )}
      {edit && <BucketEdit k={edit} onClose={() => setEdit(null)} onDelete={keys.length > 1 ? () => { setDel(edit); setEdit(null) } : undefined} />}
      {del && <BucketDelete k={del} onClose={() => setDel(null)} />}
    </section>
  )
}

/** 編輯一格：圖示、名稱、花費或存錢；存錢格順便選哪些存款算在這裡。按儲存才生效 */
function BucketEdit({ k, onClose, onDelete }: { k: Bucket; onClose: () => void; onDelete?: () => void }) {
  const { state, setBudgetCfg, flash } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const m = BUCKET_META[k], d = DEFAULT_BUCKET_META[k]
  const src = saveSources(state)
  const [emoji, setEmoji] = useState(m.emoji)
  const [label, setLabel] = useState(m.label)
  const [save, setSave] = useState(isSaveBucket(cfg, k))
  const [from, setFrom] = useState(() => src.filter((a) => saveSlot(cfg, a.key) === k).map((a) => a.key))
  const name = label.trim() || d.label
  const dup = visibleBuckets(cfg).some((x) => x !== k && BUCKET_META[x].label === name)
  const submit = () => {
    const names = { ...(cfg.names ?? {}) }
    const icon = emoji.trim() || d.emoji
    const own = { ...(name !== d.label ? { label: name } : {}), ...(icon !== d.emoji ? { emoji: icon } : {}) }
    if (Object.keys(own).length) names[k] = own
    else delete names[k]
    const saveMap = { ...(cfg.saveMap ?? {}) }
    if (save) for (const a of src) {
      if (from.includes(a.key)) saveMap[a.key] = k
      else if (saveSlot(cfg, a.key) === k || (!saveMap[a.key] && a.key === 'savings' && k === 'goal')) saveMap[a.key] = 'none'
    }
    setBudgetCfg({ ...cfg, names, saveMap, kind: { ...(cfg.kind ?? {}), [k]: save ? 'save' : 'spend' } })
    flash(`已儲存「${name}」`)
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title="編輯格子" footer={<button className="btn primary" style={{ width: '100%' }} disabled={dup} onClick={submit}>儲存</button>}>
      <div className="form-stack">
        <div className="bk-hero">
          <input className="bk-emoji" style={{ background: `${m.color}2e` }} value={emoji} placeholder={d.emoji} maxLength={12} onFocus={(e) => e.target.select()} onChange={(e) => setEmoji(e.target.value)} aria-label="圖示" />
          <input className="bk-name" value={label} placeholder={d.label} maxLength={8} onChange={(e) => setLabel(e.target.value)} aria-label="名稱" />
        </div>
        {dup && <p className="small neg">已經有一格叫「{name}」了，請換一個名字。</p>}
        <div className="bk-kinds" role="radiogroup" aria-label="花費或存錢">
          <button type="button" role="radio" aria-checked={!save} className={!save ? 'on' : ''} onClick={() => setSave(false)}><b>花費</b><span>看這個月還剩多少</span></button>
          <button type="button" role="radio" aria-checked={save} className={save ? 'on' : ''} onClick={() => setSave(true)}><b>存錢</b><span>看這個月存了多少</span></button>
        </div>
        {save && (
          <div>
            <span className="field-label">哪些存款算在這裡</span>
            {src.length ? (
              <div className="bk-chips">
                {src.map((a) => {
                  const on = from.includes(a.key)
                  return <button key={a.key} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setFrom(on ? from.filter((x) => x !== a.key) : [...from, a.key])}>{a.emoji} {a.label}</button>
                })}
              </div>
            ) : <p className="muted small">還沒有證券戶、儲蓄帳戶或撲滿，可以先到「資產」頁新增撲滿。</p>}
            {src.length > 0 && <p className="muted tiny">每種存款只會算在一格，在這裡選了就會從別格移過來。</p>}
          </div>
        )}
        {onDelete && <button type="button" className="bk-del" onClick={onDelete}>刪除這一格</button>}
      </div>
    </Sheet>
  )
}

/** 刪除一格：先選裡面的項目和比例要移到哪裡 */
function BucketDelete({ k, onClose }: { k: Bucket; onClose: () => void }) {
  const { state, setBudgetCfg, flash } = useStore()
  const cfg: BudgetCfg = state.budgetCfg ?? {}
  const others = visibleBuckets(cfg).filter((x) => x !== k)
  const [to, setTo] = useState<Slot>(others.includes('life') ? 'life' : others[0])
  const m = BUCKET_META[k], pct = bucketPct(state)[k]
  const kinds = saveSources(state).filter((a) => saveSlot(cfg, a.key) === k)
  const lost = kinds.length > 0 && !(to !== 'none' && isSaveBucket(cfg, to))
  const go = () => {
    setBudgetCfg(removeBucket(cfg, k, to))
    flash(to === 'none' && pct ? `已刪除「${m.label}」，請重新分配 ${pct}%` : `已刪除「${m.label}」`)
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={`刪除「${m.label}」`} footer={
      <div className="piggy-foot">
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn primary" onClick={go}>刪除這一格</button>
      </div>
    }>
      <div className="form-stack">
        <Field label="裡面的項目要移到哪裡">
          <select value={to} onChange={(e) => setTo(e.target.value as Slot)}>
            {([...others, 'none'] as Slot[]).map((x) => <option key={x} value={x}>{BUCKET_META[x].emoji} {BUCKET_META[x].label}</option>)}
          </select>
        </Field>
        <p className="muted small">{to === 'none' ? `這些花費不再佔預算，仍會算進總支出。空出來的 ${pct}% 要到「分配比例」重新分配。` : `原本的 ${pct}% 會一起加到「${BUCKET_META[to].label}」。`}記帳紀錄都會保留，之後也可以加回來。</p>
        {lost && <p className="small neg">注意：「{kinds.map((a) => a.label).join('、')}」的錢，之後不會顯示在預算進度裡。</p>}
      </div>
    </Sheet>
  )
}

export function BucketSelect({ value, onChange, label }: { value: Slot; onChange: (v: Slot) => void; label: string }) {
  const { state } = useStore()
  const slots: Slot[] = [...visibleBuckets(state.budgetCfg), 'none']
  return (
    <select className="bucket-select" style={{ borderColor: BUCKET_META[value].color }} value={value} onChange={(e) => onChange(e.target.value as Slot)} aria-label={`${label} 放在哪一格`}>
      {slots.map((k) => <option key={k} value={k}>{BUCKET_META[k].emoji} {BUCKET_META[k].label}</option>)}
    </select>
  )
}

/** 設定：每個分類／子分類放在哪一格 */
export function BucketMapSettings() {
  const { state, expCats, setBucket } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  // 整個分類（含所有子分類）都不列入的，收到最下面
  const isOut = (c: CatDef) => slotOfCat(state, c.key) === 'none' && c.subs.every((sb) => slotOfCat(state, c.key, sb) === 'none')
  const out = expCats.filter(isOut)
  const row = (c: CatDef) => {
    const g = slotOfCat(state, c.key)
    const diff = c.subs.filter((sb) => slotOfCat(state, c.key, sb) !== g).length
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
            <BucketSelect value={slotOfCat(state, c.key, sb)} onChange={(v) => setBucket(`${c.key}|${sb}`, v)} label={`${c.key} ${sb}`} />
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
          <p className="muted tiny">這些分類的花費不佔預算額度，但仍會算進總支出。</p>
        </details>
      )}
    </section>
  )
}

/** 設定：有專案標籤的旅行或活動，整趟放在同一格 */
export function ProjectSlotSettings() {
  const { state, setProjectSlot, hidden } = useStore()
  const slots: Slot[] = [...visibleBuckets(state.budgetCfg), 'none']
  const list = projectList(state).filter((p) => p.expense > 0)
  if (!list.length) return null
  return (
    <section className="card prefs-card" id="project-slots">
      <div className="card-head"><h2>整趟旅行放哪一格</h2></div>
      <p className="muted small">有專案標籤的花費，可以整趟指定一格。小旅行不用設；出國這種大旅行可以指定到別格，平常的額度就不會被吃掉。</p>
      <div className="limit-list">
        {list.map((p) => {
          const own = state.projectMap?.[p.project]
          const v = own && resolveSlot(state.budgetCfg, own)
          return (
            <div key={p.project} className="limit-row">
              <span className="limit-name">🏷️ {p.project}<span className="muted tiny bmap-diff">{p.first.slice(0, 7).replace('-', '/')}・{money(p.expense, hidden)}</span></span>
              <select className="bucket-select" style={v ? { borderColor: BUCKET_META[v].color } : undefined} value={v ?? ''} onChange={(e) => setProjectSlot(p.project, (e.target.value || undefined) as Slot | undefined)} aria-label={`專案 ${p.project} 放在哪一格`}>
                <option value="">依各筆分類</option>
                {slots.map((k) => <option key={k} value={k}>{BUCKET_META[k].emoji} {BUCKET_META[k].label}</option>)}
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
