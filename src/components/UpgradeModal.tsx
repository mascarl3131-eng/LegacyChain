import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { Check, Diamond, LockKeyhole, ShieldCheck, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

const FEATS = ['f1', 'f2', 'f3', 'f4', 'f5', 'originsTitle'];

export default function UpgradeModal() {
  const { upgradeOpen, setUpgradeOpen, lang, purchasePremium, premiumCheckoutLoading,
    premiumCheckoutError, session, loginWithGoogle } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (!node || !upgradeOpen) return;
    node.showModal();
    return () => node.close();
  }, [upgradeOpen]);
  if (!upgradeOpen) return null;

  return (
    <dialog ref={dialog} aria-labelledby="upgrade-title" className="premium-offer-dialog"
      onCancel={(e) => { e.preventDefault(); setUpgradeOpen(false); }}
      onClick={(e) => { if(e.target === e.currentTarget) setUpgradeOpen(false); }}>
      <article className="premium-offer-card">
        <button type="button" className="premium-offer-close" aria-label={t('close',lang)} onClick={() => setUpgradeOpen(false)}>
          <X size={23} aria-hidden="true"/>
        </button>
        <header className="premium-offer-header">
          <div className="premium-offer-emblem"><Diamond size={30} strokeWidth={1.5} aria-hidden="true"/></div>
          <span className="workspace-eyebrow">LEGACYCHAIN PREMIUM</span>
          <h2 id="upgrade-title">{t('upgradeTitle', lang)}</h2>
          <p>{t('upgradeDesc', lang)}</p>
        </header>
        <div className="premium-offer-body">
          <div className="premium-offer-price">
            <bdi>{new Intl.NumberFormat(lang,{style:'currency',currency:'EUR'}).format(9.99)}</bdi>
            <span>{t('once', lang)}</span>
          </div>
          <ul className="premium-offer-features">
            {FEATS.map(f => <li key={f}><Check size={19} aria-hidden="true"/><span>{t(f,lang)}</span></li>)}
          </ul>
          {session ? (
            <button type="button" className="premium-offer-cta" onClick={purchasePremium} disabled={premiumCheckoutLoading} aria-busy={premiumCheckoutLoading}>
              {premiumCheckoutLoading ? t('checkoutStarting', lang) : t('unlockBtn', lang)}
            </button>
          ) : (
            <div className="premium-offer-account">
              <p>{t('premiumNeedsAccount',lang)}</p>
              <button type="button" className="premium-offer-google" onClick={() => void loginWithGoogle()}>
                <span aria-hidden="true">G</span>{t('googleLogin',lang)}
              </button>
            </div>
          )}
          {premiumCheckoutError && <p className="premium-offer-error" role="alert">{premiumCheckoutError}</p>}
          <div className="premium-offer-trust">
            <strong><ShieldCheck size={19} aria-hidden="true"/>{t('securePayment',lang)}</strong>
            <div><span><LockKeyhole size={14} aria-hidden="true"/> {t('encryptedCheckout',lang)}</span><span>{t('poweredByStripe',lang)}</span></div>
            <p>{t('cardDataNotice',lang)}</p>
          </div>
          <div className="premium-offer-links">
            <a href="/legal/terms.html" target="_blank" rel="noopener noreferrer">{t('termsPolicy',lang)}</a>
            <a href="/legal/refund.html" target="_blank" rel="noopener noreferrer">{t('refundPolicy',lang)}</a>
          </div>
        </div>
      </article>
    </dialog>
  );
}