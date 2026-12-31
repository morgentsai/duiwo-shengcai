import { useState } from 'react'
import type { Wish } from '../types'
import { expenseCats } from '../types'
import { resolvePrefs, todayStr, uid, wishPlan } from '../logic'
import { useStore } from '../store'
import { Field, Money, Progress, Sheet } from './ui'
import { IconChevron } from './icons'

const toNum = (v: string) => Math.max(0, Math.round(Number(v.replace(/[^\d.]/g, '')) || 0))
const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined)
const NEW_JAR = '__new'

/** 夢想購物清單：想買的東西、要存在哪個撲滿、存到多少；存夠了一鍵買下，記成支出並從撲滿扣掉 */
export function WishCard() {
  const { state, moveWish } = useStore()
  const { open, done, left } = wishPlan(state)
  const [edit, setEdit] = useState<Wish | null>(null)
  const [buy, setBuy] = useState<Wish | null>(null)
  const [sorting, setSorting] = useState(false)
  const jarOf = (id?: string) => state.jars?.find((j) => j.id === id)
  const add = () => setEdit({ id: uid(), name: '', emoji: '🎁', price: 0, jarId: state.jars?.[0]?.id })

  return (
    <section className="card half" id="wish-card">
      <div className="card-head">
        <h2>夢想購物清單</h2>
        <span className="wish-head">
          {open.length > 1 && <button type="button" className="sort-toggle" onClick={() => setSorting(!sorting)}>{sorting ? '完成' : '調整順序'}</button>}
          {!sorting && <button className="btn small ghost" onClick={add}>＋ 新增</button>}
        </span>
      </div>
      {!open.length && !done.length && <p className="empty">把想買的東西寫下來，選一個撲滿慢慢存。存夠了，就能在這裡把它帶回家。</p>}
      {open.length > 0 && <p className="muted small">{open.length} 個夢想，{left > 0 ? <>還差 <Money v={left} /></> : '錢都存夠了 🎉'}</p>}
      <div className="bk-list">
        {open.map(({ wish: w, saved, ready }, i) => {
          const jar = jarOf(w.jarId)
          return (
            <div key={w.id} className="wish">
              <div className="bk-row">
                <button type="button" className="wish-main" disabled={sorting} onClick={() => setEdit(w)} aria-label={`編輯 ${w.name}`}>
                  <span className="bk-icon wish-icon">{w.emoji}</span>
                  <span className="bk-text">
                    <b>{w.name}</b>
                    <span className="muted tiny">{jar ? `${jar.emoji} ${jar.name}` : '還沒選撲滿'}{w.note ? `・${w.note}` : ''}</span>
                  </span>
                  <Money v={w.price} className="wish-price" />
                  {!sorting && <IconChevron className="chev" size={16} />}
                </button>
                {sorting && (
                  <span className="sort-btns">
                    <button type="button" className="icon-btn" disabled={i === 0} onClick={() => moveWish(w.id, -1)} aria-label={`${w.name} 上移`}>↑</button>
                    <button type="button" className="icon-btn" disabled={i === open.length - 1} onClick={() => moveWish(w.id, 1)} aria-label={`${w.name} 下移`}>↓</button>
                  </span>
                )}
              </div>
              {!sorting && (
                <div className="wish-foot">
                  <div className="wish-bar">
                    <Progress value={saved} max={w.price} tone="green" />
                    <span className="muted tiny">{ready ? '存夠了，可以買了 🎉' : <>已存 <Money v={saved} />・還差 <Money v={w.price - saved} /></>}</span>
                  </div>
                  <button className={`btn small ${ready ? 'primary' : 'ghost'}`} onClick={() => setBuy(w)}>買下</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {done.length > 0 && (
        <details className="bmap-out">
          <summary>✨ 已實現（{done.length}）</summary>
          <div className="bk-list">
            {done.map((w) => (
              <button key={w.id} type="button" className="bk-row" onClick={() => setEdit(w)} aria-label={`查看 ${w.name}`}>
                <span className="bk-icon wish-icon">{w.emoji}</span>
                <span className="bk-text"><b>{w.name}</b><span className="muted tiny">{w.done!.date.replace(/-/g, '/')} 買下</span></span>
                <Money v={w.done!.amount} className="wish-price" />
              </button>
            ))}
          </div>
        </details>
      )}
      {edit && <WishEdit w={edit} onClose={() => setEdit(null)} />}
      {buy && <WishBuy w={buy} onClose={() => setBuy(null)} />}
    </section>
  )
}

function WishEdit({ w, onClose }: { w: Wish; onClose: () => void }) {
  const { state, saveWish, deleteWish, flash } = useStore()
  const isNew = !state.wishes?.some((x) => x.id === w.id)
  const jars = state.jars ?? []
  const [name, setName] = useState(w.name)
  const [emoji, setEmoji] = useState(w.emoji)
  const [price, setPrice] = useState(w.price ? String(w.price) : '')
  const [jarId, setJarId] = useState(jars.some((j) => j.id === w.jarId) ? w.jarId! : isNew ? NEW_JAR : '')
  const [note, setNote] = useState(w.note ?? '')
  const [url, setUrl] = useState(w.url ?? '')
  const link = url.trim()
  const badUrl = !!link && !safeUrl(link)
  const ok = !!name.trim() && toNum(price) > 0 && !badUrl
  const submit = () => {
    saveWish(
      { ...w, name: name.trim(), emoji: emoji.trim() || '🎁', price: toNum(price), jarId: jarId && jarId !== NEW_JAR ? jarId : undefined, note: note.trim() || undefined, url: link || undefined },
      jarId === NEW_JAR ? { name: '夢想基金', emoji: '🌠' } : undefined,
    )
    flash(isNew ? `已加入「${name.trim()}」` : '已儲存')
    onClose()
  }
  const remove = () => {
    if (!window.confirm(`要從清單刪除「${w.name}」嗎？${w.done ? '記帳紀錄會保留。' : '撲滿裡的錢不會動。'}`)) return
    deleteWish(w.id)
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={w.done ? '已實現的夢想' : isNew ? '新增夢想' : '編輯夢想'} footer={<button className="btn primary" style={{ width: '100%' }} disabled={!ok} onClick={submit}>{isNew ? '加入清單' : '儲存'}</button>}>
      <div className="form-stack">
        <div className="bk-hero">
          <input className="bk-emoji wish-icon" value={emoji} placeholder="🎁" maxLength={12} onFocus={(e) => e.target.select()} onChange={(e) => setEmoji(e.target.value)} aria-label="圖示" />
          <input className="bk-name" value={name} placeholder="想買什麼？" maxLength={30} onChange={(e) => setName(e.target.value)} aria-label="名稱" />
        </div>
        <Field label="大約多少錢"><input type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="例如 6000" /></Field>
        {!w.done && (
          <Field label="存在哪個撲滿" hint="同一個撲滿有好幾個夢想時，會照清單順序先存滿前面的。">
            <select value={jarId} onChange={(e) => setJarId(e.target.value)}>
              <option value="">先不選</option>
              {jars.map((j) => <option key={j.id} value={j.id}>{j.emoji} {j.name}（{j.balance.toLocaleString()}）</option>)}
              <option value={NEW_JAR}>＋ 新增「夢想基金」撲滿</option>
            </select>
          </Field>
        )}
        <Field label="商品網址（選填）" hint={badUrl ? '網址要以 http:// 或 https:// 開頭' : safeUrl(link) ? <a className="link" href={safeUrl(link)} target="_blank" rel="noopener noreferrer">打開商品頁 ›</a> : undefined}>
          <input inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </Field>
        <Field label="備註（選填）"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="例如：等週年慶、想要米色" /></Field>
        {w.done && <button type="button" className="bk-del wish-back" onClick={() => { saveWish({ ...w, done: undefined }); flash('已放回清單（記帳紀錄和撲滿不會變動）'); onClose() }}>放回清單</button>}
        {!isNew && <button type="button" className="bk-del" onClick={remove}>從清單刪除</button>}
      </div>
    </Sheet>
  )
}

function WishBuy({ w, onClose }: { w: Wish; onClose: () => void }) {
  const { state, buyWish, flash } = useStore()
  const jar = state.jars?.find((j) => j.id === w.jarId)
  const [amount, setAmount] = useState(String(w.price))
  const [category, setCategory] = useState('')
  const [sub, setSub] = useState('')
  const [fromId, setFromId] = useState(resolvePrefs(state).payId)
  const [date, setDate] = useState(todayStr())
  const cats = expenseCats(state.catExtra, state.catList).filter((c) => !c.hidden)
  const cat = cats.find((c) => c.key === category)
  const subs = cat?.subs.filter((x) => !cat.hiddenSubs?.includes(x)) ?? []
  const accounts = state.accounts.filter((a) => a.kind !== 'loan' && a.kind !== 'broker')
  const value = toNum(amount)
  const take = Math.min(value, jar?.balance ?? 0)
  const ok = value > 0 && !!category && !!fromId && !!date
  return (
    <Sheet open onClose={onClose} title={`買下「${w.name}」`} footer={
      <button className="btn primary" style={{ width: '100%' }} disabled={!ok} onClick={() => { buyWish(w.id, { amount: value, category, sub: sub || undefined, fromId, date }); flash(`🎉 「${w.name}」實現了！`); onClose() }}>實現夢想 ✨</button>
    }>
      <div className="form-stack">
        <Field label="實際花了多少"><input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="分類">
          <select value={category} onChange={(e) => { setCategory(e.target.value); setSub('') }}>
            <option value="">請選擇</option>
            {cats.map((c) => <option key={c.key} value={c.key}>{c.emoji} {c.key}</option>)}
          </select>
        </Field>
        {subs.length > 0 && (
          <Field label="子分類（選填）">
            <select value={sub} onChange={(e) => setSub(e.target.value)}>
              <option value="">不指定</option>
              {subs.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
        )}
        <Field label="從哪個帳戶付">
          <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="日期"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <p className="muted small">
          會記一筆支出{jar ? <>，並從「{jar.name}」撲滿扣掉 <Money v={take} />{take < value && <>（撲滿不夠的 <Money v={value - take} /> 由帳戶直接付）</>}</> : ''}。
        </p>
      </div>
    </Sheet>
  )
}
