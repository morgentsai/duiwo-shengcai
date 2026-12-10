import { useState } from 'react'
import type { AppState, CatDef } from '../types'
import { useStore } from '../store'
import type { OpResult } from '../catops'
import { incAddCat, incAddSub, incDeleteCat, incDeleteSub, incHideSub, incMoveCat, incMoveSub, incPatchCat, incRenameCat, incRenameSub, incRestoreDefaults, incomeUsed } from '../incomeCats'
import { EMOJIS } from './CatEditor'
import { IconChevron, IconChevronL } from './icons'

const INCOME_EMOJIS = ['💼', '💰', '💵', '🪙', '🏦', '📈', '✏️', '🎓', '🏘️', '🤝', '💳', '🎁', '🧧', '🏆', '🎤', '🛍️', ...EMOJIS.filter((e) => !['💰', '🎁', '🧧'].includes(e))].slice(0, 40)

/** 設定 › 分類與子分類 › 收入：清單 → 單一分類編輯 */
export function IncomeCatManager() {
  const { state, incCats, catOp, flash } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const run = (f: (s: AppState) => OpResult) => { const r = catOp(f); flash(r.ok ? r.msg : r.error); return r }
  const cur = open ? incCats.find((c) => c.key === open) : undefined
  if (open && cur) return <IncomeCatEdit cat={cur} back={() => setOpen(null)} onRenamed={setOpen} run={run} />

  return (
    <>
      <div className="set-group">
        {incCats.map((c) => (
          <button key={c.key} className={`set-row cat-row ${c.hidden ? 'is-hidden' : ''}`} onClick={() => setOpen(c.key)} aria-label={`編輯收入分類 ${c.key}`}>
            <span className="set-icon plain">{c.emoji}</span>
            <span className="set-title">
              <span>{c.key}{c.custom && <span className="tag">自訂</span>}{c.hidden && <span className="tag muted-tag">已隱藏</span>}</span>
              <span className="set-sub">{c.subs.length} 個子分類・{incomeUsed(state, c.key)} 筆</span>
            </span>
            <IconChevron className="chev" size={16} />
          </button>
        ))}
      </div>
      {adding ? (
        <div className="inline-add">
          <input autoFocus value={newName} placeholder="新收入分類（例如：講師費）" maxLength={10} onChange={(e) => setNewName(e.target.value)} aria-label="新收入分類名稱" />
          <button className="btn small primary" disabled={!newName.trim()} onClick={() => { const r = run((s) => incAddCat(s, newName)); if (r.ok) { setAdding(false); setOpen(newName.trim()); setNewName('') } }}>新增</button>
          <button className="btn small ghost" onClick={() => setAdding(false)}>取消</button>
        </div>
      ) : (
        <div className="list-actions center">
          <button className="btn ghost small" onClick={() => setAdding(true)}>＋ 新增收入分類</button>
          <button className="btn ghost small" onClick={() => window.confirm('補回被刪除的內建收入分類？你自訂或改過名的不會被動到。') && run(incRestoreDefaults)}>恢復預設分類</button>
        </div>
      )}
      <p className="set-foot">點分類可改名、換圖示、排序、隱藏、刪除，也能新增與編輯子分類。改名會同步更新所有收入紀錄與記帳預設值。</p>
    </>
  )
}

function IncomeCatEdit({ cat, back, onRenamed, run }: { cat: CatDef; back: () => void; onRenamed: (k: string) => void; run: (f: (s: AppState) => OpResult) => OpResult }) {
  const { state, incCats, catEdit, flash } = useStore()
  const [name, setName] = useState(cat.key)
  const [emoji, setEmoji] = useState('')
  const [newSub, setNewSub] = useState('')
  const [editSub, setEditSub] = useState<string | null>(null)
  const [subName, setSubName] = useState('')
  const [del, setDel] = useState(false)
  const [delTo, setDelTo] = useState('')
  const idx = incCats.findIndex((c) => c.key === cat.key)
  const count = incomeUsed(state, cat.key)
  const others = incCats.filter((c) => c.key !== cat.key)

  return (
    <div className="cat-edit">
      <button className="set-back" onClick={back}><IconChevronL size={18} /> 全部收入分類</button>
      <div className="cat-edit-head">
        <span className="cat-big">{cat.emoji}</span>
        <div>
          <h3 className="set-sub-title">{cat.key}</h3>
          <span className="muted small">{count} 筆收入・第 {idx + 1}／{incCats.length} 個</span>
        </div>
      </div>

      <div className="set-group-h">名稱</div>
      <div className="set-group pad">
        <div className="inline-add">
          <input value={name} maxLength={10} onChange={(e) => setName(e.target.value)} aria-label="收入分類名稱" />
          <button className="btn small primary" disabled={!name.trim() || name.trim() === cat.key} onClick={() => { if (run((s) => incRenameCat(s, cat.key, name)).ok) onRenamed(name.trim()) }}>改名</button>
        </div>
        <p className="muted tiny">改名會同步更新 {count} 筆收入紀錄與記帳預設值。</p>
      </div>

      <div className="set-group-h">圖示</div>
      <div className="set-group pad">
        <div className="emoji-grid">
          {INCOME_EMOJIS.map((e) => (
            <button key={e} className={`emoji-btn ${cat.emoji === e ? 'on' : ''}`} onClick={() => catEdit((s) => incPatchCat(s, cat.key, { emoji: e }))} aria-label={`圖示 ${e}`}>{e}</button>
          ))}
        </div>
        <div className="inline-add">
          <input value={emoji} maxLength={4} placeholder="或輸入任何表情符號" onChange={(e) => setEmoji(e.target.value)} aria-label="自訂圖示" />
          <button className="btn small" disabled={!emoji.trim()} onClick={() => { catEdit((s) => incPatchCat(s, cat.key, { emoji: emoji.trim() })); setEmoji('') }}>套用</button>
        </div>
      </div>

      <div className="set-group-h">設定</div>
      <div className="set-group pad">
        <div className="order-row">
          <span>排序</span>
          <button className="btn small ghost" disabled={idx <= 0} onClick={() => catEdit((s) => incMoveCat(s, cat.key, -1))}>↑ 上移</button>
          <button className="btn small ghost" disabled={idx >= incCats.length - 1} onClick={() => catEdit((s) => incMoveCat(s, cat.key, 1))}>↓ 下移</button>
        </div>
        <label className="toggle-row">
          <span>在記帳選單顯示<br /><span className="muted tiny">關閉＝隱藏：記帳時看不到，但舊紀錄與分析照常顯示</span></span>
          <input type="checkbox" className="switch" checked={!cat.hidden} onChange={(e) => { catEdit((s) => incPatchCat(s, cat.key, { hidden: !e.target.checked || undefined })); flash(e.target.checked ? '已顯示' : '已隱藏（紀錄仍保留）') }} />
        </label>
      </div>

      <div className="set-group-h">子分類（{cat.subs.length}）</div>
      <div className="set-group">
        {cat.subs.map((sb, i) => {
          const hid = cat.hiddenSubs?.includes(sb)
          const n = incomeUsed(state, cat.key, sb)
          return (
            <div key={sb} className={`sub-row ${hid ? 'is-hidden' : ''}`}>
              <div className="sub-row-main">
                <span className="sub-name">{sb}{hid && <span className="tag muted-tag">隱藏</span>}<span className="muted tiny"> {n} 筆</span></span>
                <button className="icon-btn sm" disabled={i === 0} onClick={() => catEdit((s) => incMoveSub(s, cat.key, sb, -1))} aria-label={`${sb} 上移`}>↑</button>
                <button className="icon-btn sm" disabled={i === cat.subs.length - 1} onClick={() => catEdit((s) => incMoveSub(s, cat.key, sb, 1))} aria-label={`${sb} 下移`}>↓</button>
                <button className="btn small ghost" onClick={() => { setEditSub(editSub === sb ? null : sb); setSubName(sb) }} aria-expanded={editSub === sb}>{editSub === sb ? '收合' : '編輯'}</button>
              </div>
              {editSub === sb && (
                <div className="sub-edit">
                  <div className="inline-add">
                    <input value={subName} maxLength={12} onChange={(e) => setSubName(e.target.value)} aria-label="子分類名稱" />
                    <button className="btn small primary" disabled={!subName.trim() || subName.trim() === sb} onClick={() => { if (run((s) => incRenameSub(s, cat.key, sb, subName)).ok) setEditSub(null) }}>改名</button>
                  </div>
                  <div className="list-actions">
                    <button className="btn small ghost" onClick={() => { catEdit((s) => incHideSub(s, cat.key, sb, !hid)); flash(hid ? '已顯示' : '已隱藏（紀錄仍保留）') }}>{hid ? '取消隱藏' : '隱藏'}</button>
                    <button className="btn small ghost danger" onClick={() => { if (window.confirm(n ? `「${sb}」有 ${n} 筆紀錄。刪除後這些紀錄會留在「${cat.key}」，只是沒有子分類。確定刪除？` : `刪除子分類「${sb}」？`)) { run((s) => incDeleteSub(s, cat.key, sb)); setEditSub(null) } }}>刪除</button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        <div className="inline-add pad">
          <input value={newSub} maxLength={12} placeholder="＋ 新增子分類" onChange={(e) => setNewSub(e.target.value)} aria-label="新增子分類名稱" />
          <button className="btn small primary" disabled={!newSub.trim()} onClick={() => { if (run((s) => incAddSub(s, cat.key, newSub)).ok) setNewSub('') }}>新增</button>
        </div>
      </div>

      <div className="set-group-h">刪除</div>
      <div className="set-group pad">
        {!del ? (
          <button className="btn small ghost danger" onClick={() => {
            if (count) return setDel(true)
            if (window.confirm(`刪除收入分類「${cat.key}」？`)) { const r = run((s) => incDeleteCat(s, cat.key)); if (r.ok) back() }
          }}>刪除這個分類</button>
        ) : (
          <div className="del-panel">
            <p className="small">「{cat.key}」有 {count} 筆收入紀錄。要搬到哪個分類？</p>
            <select value={delTo} onChange={(e) => setDelTo(e.target.value)} aria-label="搬到哪個分類">
              <option value="">選擇分類…</option>
              {others.map((c) => <option key={c.key} value={c.key}>{c.emoji} {c.key}</option>)}
            </select>
            <div className="list-actions">
              <button className="btn small danger" disabled={!delTo} onClick={() => { const r = run((s) => incDeleteCat(s, cat.key, delTo)); if (r.ok) back() }}>搬過去並刪除</button>
              <button className="btn small ghost" onClick={() => { catEdit((s) => incPatchCat(s, cat.key, { hidden: true })); flash('已改成隱藏，紀錄保留'); setDel(false) }}>改成隱藏</button>
              <button className="btn small ghost" onClick={() => setDel(false)}>取消</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
