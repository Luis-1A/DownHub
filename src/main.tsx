import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// PWA: registra o service worker do DownHub (cache do app shell; /api/* nunca é cacheado).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const tinhaControle = !!navigator.serviceWorker.controller; let recarregou = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (!tinhaControle || recarregou || Date.now() - Number(sessionStorage.getItem('downhub:sw-reload') || 0) < 10000) return; recarregou = true; sessionStorage.setItem('downhub:sw-reload', String(Date.now())); window.location.reload(); }); navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => { const checar = () => reg.update().catch(() => {}); window.addEventListener('focus', checar); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checar(); }); }).catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
