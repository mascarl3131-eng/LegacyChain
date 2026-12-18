import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@fontsource-variable/lora'
import './index.css'
import App from './App.tsx'
import { StoreProvider } from './lib/store'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.MODE !== 'demo') {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        updateViaCache: 'none',
      });
      if (!registration) return;
      await registration.update();
    } catch {
      // The online app also works when storage or service workers are disabled.
      return;
    }

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (sessionStorage.getItem('legacychain-sw-reloaded')) return;
      sessionStorage.setItem('legacychain-sw-reloaded', '1');
      window.location.reload();
    });
  });
}
