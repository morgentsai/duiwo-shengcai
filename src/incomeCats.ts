import type { AppState, CatDef, Tx } from './types'
import { INCOME_CATEGORIES } from './types'
import type { OpResult } from './catops'

/**
 * 收入分類編輯（改名、新增、刪除、隱藏、排序、子分類）。
 * 收入紀錄用「名稱」對應分類，所以改名時一起更新所有收入紀錄與記帳預設值。
 */
export const incomeCatsOf = (s: AppState): CatDef[] =>
  (s.incomeCatList?.length ? s.incomeCatList : INCOME_CATEGORIES).map((c) => ({ ...c, subs: [...c.subs], hiddenSubs: c.hiddenSubs ? [...c.hiddenSubs] : undefined }))

const COLORS = ['#34C759', '#30B0C7', '#0A84FF', '#5E5CE6', '#FF9F0A', '#AF52DE', '#FF375F', '#8E8E93', '#A2845E']
const clean = (n: string, max: number) => n.trim().replace(/[|*]/g, '').slice(0, max)
const ok = (state: AppState, msg: string): OpResult => ({ ok: true, state, msg })
const err = (error: string): OpResult => ({ ok: false, error })
const setList = (s: AppState, list: CatDef[]): AppState => ({ ...s, incomeCatList: list })
const mapIncome = (s: AppState, f: (t: Tx) => Tx): Tx[] => s.txs.map((t) => (t.type === 'income' ? f(t) : t))

export const incomeUsed = (s: AppState, cat: string, sub?: string) =>
  s.txs.filter((t) => t.type === 'income' && t.category === cat && (sub === undefined || (t.sub ?? '') === sub)).length

export function incAddCat(s: AppState, raw: string, emoji = '💰'): OpResult {
  const key = clean(raw, 10)
  if (!key) return err('名稱不能空白')
  const list = incomeCatsOf(s)
  if (list.some((c) => c.key === key)) return err(`已經有「${key}」了`)
  return ok(setList(s, [...list, { key, emoji, color: COLORS[list.length % COLORS.length], subs: [], custom: true }]), `已新增收入分類「${key}」`)
}

export function incRenameCat(s: AppState, from: string, raw: string): OpResult {
  const to = clean(raw, 10)
  if (!to) return err('名稱不能空白')
  if (to === from) return ok(s, '名稱沒有變')
  const list = incomeCatsOf(s)
  if (list.some((c) => c.key === to)) return err(`已經有「${to}」，請換一個名字`)
  const next = list.map((c) => (c.key === from ? { ...c, key: to, origin: c.origin ?? (c.custom ? undefined : from) } : c))
  const txs = mapIncome(s, (t) => (t.category === from ? { ...t, category: to } : t))
  const prefs = s.prefs && s.prefs.incomeCat === from ? { ...s.prefs, incomeCat: to } : s.prefs
  return ok({ ...setList(s, next), txs, prefs }, `已改名為「${to}」，${incomeUsed(s, from)} 筆紀錄一起更新`)
}

/** 刪除分類：有紀錄時改歸到另一個分類（to），沒有紀錄直接刪 */
export function incDeleteCat(s: AppState, key: string, to?: string): OpResult {
  const list = incomeCatsOf(s)
  if (list.length <= 1) return err('至少要留一個收入分類')
  const n = incomeUsed(s, key)
  if (n && (!to || to === key)) return err(`「${key}」有 ${n} 筆紀錄，請先選要搬到哪個分類`)
  const txs = n ? mapIncome(s, (t) => (t.category === key ? (({ sub: _s, ...r }) => ({ ...r, category: to! }))(t) as Tx : t)) : s.txs
  const rest = list.filter((c) => c.key !== key)
  const prefs = s.prefs && s.prefs.incomeCat === key ? { ...s.prefs, incomeCat: to ?? rest[0].key, incomeSub: '' } : s.prefs
  return ok({ ...setList(s, rest), txs, prefs }, n ? `已刪除「${key}」，${n} 筆紀錄改到「${to}」` : `已刪除「${key}」`)
}

export function incPatchCat(s: AppState, key: string, patch: Partial<Pick<CatDef, 'emoji' | 'hidden'>>): AppState {
  return setList(s, incomeCatsOf(s).map((c) => (c.key === key ? { ...c, ...patch } : c)))
}

export function incMoveCat(s: AppState, key: string, d: -1 | 1): AppState {
  const list = incomeCatsOf(s)
  const i = list.findIndex((c) => c.key === key), j = i + d
  if (i < 0 || j < 0 || j >= list.length) return s
  ;[list[i], list[j]] = [list[j], list[i]]
  return setList(s, list)
}

export function incAddSub(s: AppState, cat: string, raw: string): OpResult {
  const sub = clean(raw, 12)
  if (!sub) return err('名稱不能空白')
  const list = incomeCatsOf(s)
  const c = list.find((x) => x.key === cat)
  if (!c) return err('找不到分類')
  if (c.subs.includes(sub)) return err(`「${cat}」已經有「${sub}」`)
  c.subs.push(sub)
  return ok(setList(s, list), `已新增子分類「${sub}」`)
}

export function incRenameSub(s: AppState, cat: string, from: string, raw: string): OpResult {
  const to = clean(raw, 12)
  if (!to) return err('名稱不能空白')
  const list = incomeCatsOf(s)
  const c = list.find((x) => x.key === cat)
  if (!c) return err('找不到分類')
  if (to !== from && c.subs.includes(to)) return err(`「${cat}」已經有「${to}」`)
  c.subs = c.subs.map((x) => (x === from ? to : x))
  if (c.hiddenSubs) c.hiddenSubs = c.hiddenSubs.map((x) => (x === from ? to : x))
  const txs = mapIncome(s, (t) => (t.category === cat && t.sub === from ? { ...t, sub: to } : t))
  const prefs = s.prefs && s.prefs.incomeCat === cat && s.prefs.incomeSub === from ? { ...s.prefs, incomeSub: to } : s.prefs
  return ok({ ...setList(s, list), txs, prefs }, `已改名為「${to}」`)
}

/** 刪子分類：原本用這個子分類的紀錄保留在分類底下，只是不再有子分類 */
export function incDeleteSub(s: AppState, cat: string, sub: string): OpResult {
  const list = incomeCatsOf(s)
  const c = list.find((x) => x.key === cat)
  if (!c) return err('找不到分類')
  c.subs = c.subs.filter((x) => x !== sub)
  if (c.hiddenSubs) c.hiddenSubs = c.hiddenSubs.filter((x) => x !== sub)
  const n = incomeUsed(s, cat, sub)
  const txs = mapIncome(s, (t) => (t.category === cat && t.sub === sub ? (({ sub: _s, ...r }) => r as Tx)(t) : t))
  const prefs = s.prefs && s.prefs.incomeCat === cat && s.prefs.incomeSub === sub ? { ...s.prefs, incomeSub: '' } : s.prefs
  return ok({ ...setList(s, list), txs, prefs }, n ? `已刪除「${sub}」，${n} 筆紀錄保留在「${cat}」` : `已刪除「${sub}」`)
}

export function incHideSub(s: AppState, cat: string, sub: string, hide: boolean): AppState {
  return setList(s, incomeCatsOf(s).map((c) => c.key !== cat ? c : { ...c, hiddenSubs: hide ? [...new Set([...(c.hiddenSubs ?? []), sub])] : (c.hiddenSubs ?? []).filter((x) => x !== sub) }))
}

export function incMoveSub(s: AppState, cat: string, sub: string, d: -1 | 1): AppState {
  const list = incomeCatsOf(s)
  const c = list.find((x) => x.key === cat)
  if (!c) return s
  const i = c.subs.indexOf(sub), j = i + d
  if (i < 0 || j < 0 || j >= c.subs.length) return s
  ;[c.subs[i], c.subs[j]] = [c.subs[j], c.subs[i]]
  return setList(s, list)
}

export function incRestoreDefaults(s: AppState): OpResult {
  const list = incomeCatsOf(s)
  const have = new Set(list.flatMap((c) => [c.key, c.origin ?? '']))
  const add = INCOME_CATEGORIES.filter((c) => !have.has(c.key)).map((c) => ({ ...c, subs: [...c.subs] }))
  return add.length ? ok(setList(s, [...list, ...add]), `已補回 ${add.length} 個內建收入分類`) : ok(s, '內建收入分類都還在')
}
