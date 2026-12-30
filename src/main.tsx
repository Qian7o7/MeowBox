import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

const capturedErrors: string[] = [];
window.addEventListener('error', (e) => {
  capturedErrors.push(e.message || 'Unknown error');
});
window.addEventListener('unhandledrejection', (e) => {
  capturedErrors.push(String(e.reason));
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}

// Smoke test readiness beacon (main process ignores this unless --smoke-test is passed)
setTimeout(() => {
  const ok = Boolean(window.meowbox) && Boolean(document.getElementById('root')?.children.length);
  window.meowbox?.reportReady({ ok, errors: capturedErrors });
}, 1200);
