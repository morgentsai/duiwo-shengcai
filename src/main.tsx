import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './theme.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// 電腦版瀏覽器點日期欄只有點到小圖示才會開日曆；改成點整個日期欄就打開日曆
document.addEventListener('click', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.tagName === 'INPUT' && el.type === 'date' && typeof el.showPicker === 'function') {
    try { el.showPicker() } catch { /* 部分瀏覽器不允許，忽略 */ }
  }
}, true) // 用捕獲階段，彈出視窗裡的 stopPropagation 不會擋到

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {})
  })
}
