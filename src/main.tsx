import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles.css';
import { isNativeApp } from './services/platform.ts';
import { openTripRepository } from './services/storage/openTripRepository.ts';
import { initTheme } from './services/theme.ts';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

initTheme();

// Open trip storage first (IndexedDB takes a moment), so the app starts with its trips.
void openTripRepository().then((repo) =>
  createRoot(root).render(
    <StrictMode>
      <App repo={repo} />
    </StrictMode>,
  ),
);

// Register the service worker in production builds only, so development
// always serves fresh files. It lets the installed app open without signal.
// Not inside the Android app: it ships its files with the app, and maps are cached separately (mapCache.ts).
if (import.meta.env.PROD && !isNativeApp() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* offline support is optional */
    });
  });
}
