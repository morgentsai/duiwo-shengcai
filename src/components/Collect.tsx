import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { cashWallet, friendsOwed, money, todayStr } from '../logic'
import type { PersonGroup } from '../types'
import { PERSON_GROUPS } from '../types'
import { Money, Sheet } from './ui'

const kindLabel = (k?: string) => (k === 'loan' ? '借出' : '代墊')
const md = (d: string) => d.slice(5).replace('-', '/')

/** 收回待收款：輸入收到的金額，從最早一筆開始沖銷；可只還一部分，不算收入 */
export function CollectSheet({ onClose, friend }: { onClose: () => void; friend?: string }) {
  const { state, collectFrom, flash, hidden } = useStore()
  const owed = friendsOwed(state)
  const [who, setWho] = useState(friend ?? (owed.length === 1 ? owed[0].friend : ''))
  const f = owed.find((x) => x.friend === who)
  const [amount, setAmount] = useState(f ? String(f.amount) : '')
  const lp = state.accounts.find((a) => a.id === 'linepay-money') ?? cashWallet(state.accounts)
  const [toId, setToId] = useState(lp?.id ?? state.accounts.find((a) => a.kind === 'bank')?.id ?? '')
  const [date, setDate] = useState(todayStr())
  const [forgive, setForgive] = useState(false)
  const accounts = state.accounts.filter((a) => a.kind === 'bank' || a.kind === 'cash')
  const amt = Math.round(Number(amount.replace(/,/g, '')) || 0)
  const total = f?.amount ?? 0
  const short = total - amt
  const pick = (n: string) => {
    setWho(n)
    setAmount(String(owed.find((x) => x.friend === n)?.amount ?? ''))
    setForgive(false)
  }
  const save = () => {
    if (!f) return flash('請選擇對象')
    if (amt <= 0 && !forgive) return flash('請輸入收到的金額')
    if (amt > 0 && !toId) return flash('請選擇入帳帳戶')
    collectFrom(f.friend, amt, toId, date, forgive)
    const msg = amt >= total
      ? `已收回 ${money(total, hidden)}${amt > total ? `，多給的 ${money(amt - total, hidden)} 記為收入` : ''}`
      : forgive
        ? `已收回 ${money(amt, hidden)}，其餘 ${money(short, hidden)} 不用還`
        : `已收回 ${money(amt, hidden)}，還剩 ${money(short, hidden)}`
    flash(msg)
    onClose()
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title="收回待收款"
      footer={
        <button className="btn primary grow" style={{ width: '100%' }} disabled={!f} onClick={save}>
          {amt > 0 ? `收回 ${money(amt, hidden)}` : forgive ? '全部不用還' : '收回'}
        </button>
      }
    >
      {owed.length === 0 && <p className="empty">目前沒有待收款</p>}
      {!friend && owed.length > 1 && (
        <>
          <div className="section-label">誰還錢</div>
          <div className="chip-row">
            {owed.map((o) => (
              <button key={o.friend} type="button" className={`chip ${who === o.friend ? 'on' : ''}`} onClick={() => pick(o.friend)}>
                {o.friend} <span className="muted small">{money(o.amount, hidden)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {f && (
        <>
          <div className="collect-group">
            {f.items.map((r) => (
              <div key={r.id} className="collect-item">
                <span className="recv-tag">{kindLabel(r.kind)}</span>
                <span className="row-main">
                  <span>{r.note || kindLabel(r.kind)}</span>
                  <span className="row-sub">{md(r.date)}{r.due ? ` · 預計 ${md(r.due)} 收回` : ''}</span>
                </span>
                <span className="num">{money(r.amount, hidden)}</span>
              </div>
            ))}
            <div className="row-split"><span className="muted small">{f.friend} 共欠</span><Money v={total} className="strong" /></div>
          </div>
          <div className="amount-input income">
            <span className="cur">NT$</span>
            <input
              inputMode="numeric"
              placeholder="0"
              value={amount ? Number(amount.replace(/,/g, '')).toLocaleString('zh-TW') : ''}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
              aria-label="收到的金額"
            />
          </div>
          <div className="two-col">
            <label className="field">
              <span className="field-label">入帳帳戶</span>
              <select value={toId} onChange={(e) => setToId(e.target.value)}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span className="field-label">日期</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          {short > 0 && (
            <label className="toggle-row">
              <span>🕊️ 其餘 {money(short, hidden)} 不用還</span>
              <input type="checkbox" className="switch" checked={forgive} onChange={(e) => setForgive(e.target.checked)} />
            </label>
          )}
          <p className="hint">
            {short > 0 && !forgive && `只還一部分：從最早的一筆開始沖銷，剩下 ${money(short, hidden)} 繼續算待收。`}
            {short > 0 && forgive && '不用還的部分會記成支出：代墊算「人情公益」，借出算「借款不收回」。'}
            {short < 0 && `多給的 ${money(-short, hidden)} 會記成收入（跑腿費等）。`}
            {short === 0 && '收回只會把待收轉回帳戶餘額，不算收入。'}
          </p>
        </>
      )}
    </Sheet>
  )
}

/** 待收款（資產頁）：代墊與借出，還錢前算應收資產，不算支出 */
export function OwedCard() {
  const { state, hidden } = useStore()
  const owed = friendsOwed(state)
  const [filter, setFilter] = useState<PersonGroup | 'all'>('all')
  const [open, setOpen] = useState<string | null>(null)
  const shown = useMemo(() => (filter === 'all' ? owed : owed.filter((f) => f.group === filter)), [owed, filter])
  const total = owed.reduce((x, f) => x + f.amount, 0)
  const adv = owed.reduce((x, f) => x + f.advance, 0)
  const loan = owed.reduce((x, f) => x + f.loan, 0)
  const groupsUsed = PERSON_GROUPS.filter((g) => owed.some((f) => f.group === g.value))
  const today = todayStr()
  return (
    <>
      <section className="card">
        <div className="card-head">
          <div>
            <h2>待收款</h2>
            <p className="muted small">代墊與借出，還錢前算你的資產，不算支出</p>
          </div>
          <Money v={total} className="strong" />
        </div>
        {owed.length > 0 && (
          <p className="recv-sum small">
            <span>🤝 代墊 {money(adv, hidden)}</span>
            <span>💸 借出 {money(loan, hidden)}</span>
          </p>
        )}
        {groupsUsed.length > 0 && (
          <div className="chip-row">
            {[{ value: 'all' as const, label: '全部' }, ...groupsUsed].map((g) => (
              <button key={g.value} type="button" className={`chip small ${filter === g.value ? 'on' : ''}`} onClick={() => setFilter(g.value)}>{g.label}</button>
            ))}
          </div>
        )}
        {shown.length ? (
          <div className="owed">
            {shown.map((f) => (
              <button key={f.friend} type="button" className={`owed-row ${f.overdue ? 'overdue' : ''}`} onClick={() => setOpen(f.friend)}>
                <span className="avatar">{f.friend.slice(0, 1)}</span>
                <span className="row-main">
                  <span className="row-title">
                    {f.friend}
                    {f.advance > 0 && <span className="recv-tag">代墊</span>}
                    {f.loan > 0 && <span className="recv-tag loan">借出</span>}
                  </span>
                  <span className="row-sub">
                    {f.items.map((r) => `${md(r.date)} ${r.note ?? ''}${r.due && r.due < today ? '（已過收回日）' : ''}`).join('、')}
                  </span>
                </span>
                <Money v={f.amount} className="strong" />
              </button>
            ))}
          </div>
        ) : (
          <p className="muted small">{owed.length ? '這個分組目前沒有待收款。' : '目前沒有待收款。記帳時選「待收」，代墊或借出的錢就會出現在這裡。'}</p>
        )}
        <div className="list-actions" style={{ padding: '12px 0 0' }}>
          <button className="btn small primary" disabled={!owed.length} onClick={() => setOpen('')}>收回</button>
        </div>
      </section>
      {open !== null && <CollectSheet onClose={() => setOpen(null)} friend={open || undefined} />}
    </>
  )
}
