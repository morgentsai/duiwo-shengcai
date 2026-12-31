import { useEffect, useState } from 'react'

const bundleOf = (html: string) => /assets\/index-[\w-]+\.js/.exec(html)?.[0]

/** 打開或回到 App 時，直接問伺服器有沒有新版（略過暫存）；有的話顯示一列，點了才重新載入，不會打斷正在輸入的內容 */
export function UpdateBar() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!import.meta.env.PROD) return
    const mine = bundleOf([...document.scripts].map((x) => x.src).join(' '))
    let last = 0
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30_000) return
      last = Date.now()
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}?check=${last}`, { cache: 'no-store' })
        const live = r.ok ? bundleOf(await r.text()) : undefined
        setReady(!!mine && !!live && live !== mine)
      } catch { /* 離線就下次再看 */ }
    }
    void check()
    document.addEventListener('visibilitychange', check)
    const iv = window.setInterval(check, 5 * 60_000)
    return () => { document.removeEventListener('visibilitychange', check); window.clearInterval(iv) }
  }, [])
  if (!ready) return null
  return (
    <div className="demo-bar update-bar" role="status">
      <span>✨ 有新版本可以用了</span>
      <button onClick={() => location.replace(`${location.pathname}?v=${Date.now()}${location.hash}`)}>點我更新</button>
    </div>
  )
}
