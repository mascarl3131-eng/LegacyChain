import { openVault, needsRecovery, retryDrafts } from './lib/vault'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@fontsource-variable/lora'
import './index.css'
import './heritage-typography.css'
import App from './App.tsx'
import { StoreProvider } from './lib/store'
import { getPreferredLanguage, loadLanguage } from './lib/i18n'

// Keep the link out of subsequent URLs, including OAuth redirects. Only
// retain the invitation fields in this tab, never an OAuth response.
function captureInvitation() {
  const entry = new URL(location.href)
  const fragment = new URLSearchParams(entry.hash.slice(1))
  const invitation = fragment.get('familyInvite') || entry.searchParams.get('familyInvite')
  if (invitation) {
    const pending = new URLSearchParams({familyInvite: invitation})
    if ((fragment.get('joinSource') || entry.searchParams.get('joinSource')) === 'whatsapp') pending.set('joinSource', 'whatsapp')
    if (fragment.has('familyInvite')) entry.hash = ''
    entry.searchParams.delete('familyInvite')
    entry.searchParams.delete('joinSource')
    history.replaceState(history.state, '', entry.pathname + entry.search + entry.hash)
    try {
      sessionStorage.removeItem('legacychain-pending-invite')
      if (/^[A-Za-z0-9_-]{43}$/.test(invitation)) sessionStorage.setItem('legacychain-pending-invite', pending.toString())
    } catch { /* Do not retain a private URL when storage is unavailable. */ }
  }
}
captureInvitation()
window.addEventListener("hashchange", captureInvitation)

function warnStorage(event?: Event) {
  const recoverable = event instanceof CustomEvent && event.detail === true
  const id = recoverable ? 'draft-warning' : 'vault-warning'
  if (document.getElementById(id)) return
  const fr = (localStorage.getItem('legacychain-language') || navigator.language).startsWith('fr')
  const notice = document.createElement('div')
  notice.id = id
  notice.setAttribute('role', 'alert')
  notice.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);width:min(95%,32rem);box-sizing:border-box;z-index:99999;background:#421c12;color:white;text-align:center;padding:.75rem;border-radius:12px;font-size:.9rem;max-height:35dvh;overflow:auto'
  if (recoverable) notice.style.bottom = 'calc(72px + env(safe-area-inset-bottom, 0px))'
  else notice.style.top = 'max(.5rem,env(safe-area-inset-top, 0px))'
  notice.textContent = fr
    ? 'Stockage chiffré indisponible ou incomplet. Gardez une copie de vos modifications.'
    : 'Encrypted storage unavailable or incomplete. Keep a copy of your edits.'
  if (recoverable) {
    notice.dataset.retry = 'true'
    const text = document.createElement('span')
    text.textContent = fr
      ? 'Modifications non enregistrées. Gardez cet onglet ouvert, libérez de l’espace puis réessayez.'
      : 'Changes not saved. Keep this tab open, free up storage and retry.'
    const retry = document.createElement('button')
    retry.textContent = fr ? 'Réessayer' : 'Retry'
    retry.style.cssText = 'display:block;margin:.45rem auto 0;padding:.45rem 1rem;background:white;color:#421c12;border-radius:8px;min-height:44px'
    retry.onclick = async () => {
      retry.disabled = true
      try { await retryDrafts() }
      catch {
        text.textContent = fr ? 'Sauvegarde impossible. Copiez vos modifications avant de fermer.' : 'Still unable to save. Copy your changes before closing.'
      } finally { retry.disabled = false }
    }
    notice.replaceChildren(text, retry)
  }
  document.body.append(notice)
}
window.addEventListener('legacychain-vault-error', warnStorage)
window.addEventListener('legacychain-vault-status', () => {
  if (!needsRecovery()) document.querySelector('#draft-warning[data-retry]')?.remove()
})
// Start the chosen language and encrypted vault in parallel. No unrelated
// translation bundle is needed to render the first screen.
void Promise.all([openVault().catch(() => warnStorage()), loadLanguage(getPreferredLanguage()).catch(() => undefined)]).then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
))

if ('serviceWorker' in navigator && location.protocol !== 'file:' && import.meta.env.PROD && import.meta.env.MODE !== 'demo') {
  // Registration checks for updates. Never reload while someone is typing.
  void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
    // The online app also works when storage or service workers are disabled.
  })
}
