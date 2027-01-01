import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// PWA: registra o service worker do DownHub (cache do app shell; /api/* nunca é cacheado).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let recarregou = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (recarregou || sessionStorage.getItem('downhub:sw-reload')) return; recarregou = true; sessionStorage.setItem('downhub:sw-reload', '1'); window.location.reload(); }); navigator.serviceWorker.register('/sw.js').then((reg) => { const checar = () => reg.update().catch(() => {}); window.addEventListener('focus', checar); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checar(); }); }).catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
