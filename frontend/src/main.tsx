import React from 'react';
import ReactDOM from 'react-dom/client';
import { initializeDesktopFreshLaunchSession } from './auth/desktopSession';
import { App } from './App';
import './styles.css';
import './ui/theme.css';

initializeDesktopFreshLaunchSession();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
  });
}
