import { useState } from 'react'
import { useStore } from '../store'
import { budgetStatus, lastDayOfMonth, monthStats, shiftMonth, thisMonth, todayStr } from '../logic'
import { Money, Sheet } from './ui'

/** 月底結餘可以存進撲滿的期間：當月最後一天到隔月 3 日；回傳要結算的月份，其他日子回傳 null */
export function piggyMonth(): string | null {
  const today = todayStr()
  const month = thisMonth()
  if (today === lastDayOfMonth(month)) return month
  return Number(today.slice(8, 10)) <= 3 ? shiftMonth(month, -1) : null
}
const STEP = 100
const CELEBRATE = ['🎉', '✨', '💰', '🪙', '🌟']

/** 月底結餘 → 撲滿：最後一天自動跳出一次；到隔月 3 日前，總覽都留一個小豬按鈕可以再打開 */
export function PiggyReminder() {
  const { state, moveJar, fixJarEntry, flash } = useStore()
  const today = todayStr()
  const month = piggyMonth()
  const seenKey = `piggy-seen-${today}`
  const log = state.jarLog ?? []
  const lastDay = month ? lastDayOfMonth(month) : ''
  // 從這裡存過，或這幾天已在資產頁自己存過，都算完成，避免重複存
  const done = !!month && log.some((e) => e.key === `surplus-${month}` || (!e.key && e.amount > 0 && e.date >= lastDay && e.date <= today))
  const [open, setOpen] = useState(() => today === lastDay && !done && localStorage.getItem(seenKey) !== '1')
  if (!month) return null
  const close = () => { localStorage.setItem(seenKey, '1'); setOpen(false) }
  const budget = budgetStatus(state, month).total
  const hasBudget = budget.explicit && budget.limit > 0
  const net = monthStats(state, month).net
  const remain = Math.max(0, hasBudget ? budget.limit - budget.spent : net)
  const label = `${Number(month.slice(5))} 月`
  // 存進去的比現在算出來的結餘多（例如之後又花錢或補記投資），可以一鍵改正
  const entry = log.find((e) => e.key === `surplus-${month}`)
  const over = entry && entry.amount > remain ? entry : undefined
  return (
    <>
      {(done || remain > 0) && (
        <section className="card slim" id="piggy-card">
          <div className="slim-row">
            <span className="small">🐷 {label}{hasBudget ? '預算還剩' : '結餘'} <Money v={remain} className="strong" /></span>
            {done
              ? <span className="pill green">已存入撲滿 ✓</span>
              : <button className="btn small primary" onClick={() => setOpen(true)}>存入撲滿</button>}
          </div>
          {over && (
            <div className="piggy-fix">
              <span className="small">已存入 <Money v={over.amount} />，比結餘多了 <Money v={over.amount - remain} /></span>
              <button className="btn small primary" onClick={() => { fixJarEntry(over.id, remain); flash('撲滿金額已更正') }}>{remain > 0 ? <>改成 <Money v={remain} /></> : '取消這筆'}</button>
            </div>
          )}
          {!done && <p className="tiny muted">確定不會再花錢了再存，{Number(shiftMonth(month, 1).slice(5))} 月 3 日前都可以。</p>}
        </section>
      )}
      {open && (
        <PiggyBody
          label={label}
          remain={remain}
          net={net}
          hasBudget={hasBudget}
          jars={state.jars ?? []}
          alreadyDone={done}
          onClose={close}
          onDeposit={(jarId, value) => moveJar(jarId, value, lastDay, `${label}結餘`, `surplus-${month}`)}
        />
      )}
    </>
  )
}

function PiggyBody({ label, remain, net, hasBudget, jars, alreadyDone, onClose, onDeposit }: {
  label: string; remain: number; net: number; hasBudget: boolean; jars: { id: string; name: string; emoji: string }[]
  alreadyDone: boolean; onClose: () => void; onDeposit: (jarId: string, value: number) => void
}) {
  const [amt, setAmt] = useState(remain)
  const [jarId, setJarId] = useState(jars[0]?.id ?? '')
  const [bump, setBump] = useState(0)
  const [coins, setCoins] = useState<{ id: number; dx: number }[]>([])
  const [done, setDone] = useState(false)
  const feed = () => {
    if (amt >= remain) return
    setAmt((a) => Math.min(remain, a + STEP))
    setBump((b) => b + 1)
    const id = Date.now() + Math.random()
    setCoins((c) => [...c, { id, dx: Math.round(Math.random() * 120 - 60) }])
    window.setTimeout(() => setCoins((c) => c.filter((x) => x.id !== id)), 900)
  }
  const save = () => {
    if (!jarId || amt <= 0) return
    onDeposit(jarId, amt)
    setDone(true)
  }
  const jar = jars.find((j) => j.id === jarId)

  if (done || alreadyDone) {
    return (
      <Sheet open onClose={onClose} title="小豬吃飽了 🐷">
        <div className="piggy-done">
          <div className="confetti" aria-hidden>
            {CELEBRATE.map((c, i) => <span key={i} style={{ animationDelay: `${i * 0.08}s` }}>{c}</span>)}
          </div>
          <p className="strong">{label}的結餘已存進 {jar ? `${jar.emoji} ${jar.name}` : '撲滿'} 🎊</p>
          <p className="small muted">離夢想又近一步，下個月繼續加油！</p>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet open onClose={onClose} title="🐷 小撲滿存入時間到了" footer={
      <div className="piggy-foot">
        <button className="btn ghost" onClick={onClose}>晚點再存</button>
        <button className="btn primary" disabled={!jars.length || amt <= 0} onClick={save}>
          {jars.length ? `讓小豬吃下 ${amt.toLocaleString()} 🐷` : '先到資產頁新增撲滿'}
        </button>
      </div>
    }>
      <div className="piggy-wrap">
        <p className="small muted">來看看 {label}還剩多少！今天還會花錢的話，先按「晚點再存」，之後從總覽最上面再打開。</p>
        <div className="piggy-stats">
          <div><span className="muted small">{label}結餘（已扣投資）</span><Money v={net} sign className={net >= 0 ? 'pos' : 'neg'} /></div>
          {hasBudget && <div><span className="muted small">預算還剩</span><Money v={remain} className="strong pos" /></div>}
        </div>
        <div className="piggy-stage">
          {coins.map((c) => (
            <span key={c.id} className="coin-fly" style={{ ['--dx' as string]: `${c.dx}px` }}>🪙</span>
          ))}
          <button className={`piggy ${bump ? `bump-${bump % 2}` : ''}`} onClick={feed} aria-label="點小豬餵一點錢">🐷</button>
          <p className="small">點小豬 +{STEP} · 目前 <b className="num">{amt.toLocaleString()}</b></p>
        </div>
        <input
          type="range"
          min={0}
          max={Math.max(0, remain)}
          step={STEP}
          value={Math.min(amt, remain)}
          onChange={(e) => setAmt(Number(e.target.value))}
          disabled={remain <= 0}
          aria-label="存入金額"
        />
        <div className="piggy-chips">
          <button className="chip" onClick={() => setAmt(remain)} disabled={remain <= 0}>全部</button>
          <button className="chip" onClick={() => setAmt(Math.floor(remain / 2 / STEP) * STEP)} disabled={remain <= 0}>一半</button>
          <button className="chip" onClick={() => setAmt(0)}>不存</button>
        </div>
        {jars.length > 0 && (
          <div className="piggy-jars">
            <span className="small muted">存進哪個撲滿</span>
            <div className="piggy-chips">
              {jars.map((j) => (
                <button key={j.id} className={`chip ${jarId === j.id ? 'on' : ''}`} onClick={() => setJarId(j.id)}>{j.emoji} {j.name}</button>
              ))}
            </div>
          </div>
        )}
        {remain <= 0 && <p className="small muted">這個月沒有剩餘可以存，下個月再加油 💪</p>}
      </div>
    </Sheet>
  )
}
