import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { BookOpen, Diamond, Globe2, Images, LockKeyhole, MessageCircle, Palette, ShieldCheck, TextCursorInput, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import './upgrade-offer-v2.css';

// Keep the same six entitlements as the current offer. The descriptions reuse
// existing product copy and make the on-device mural and recording limits clear.
const FEATS = [
  { title: 'f1', icon: MessageCircle },
  { title: 'f2', icon: Images, detail: 'familyPremiumVoices' },
  { title: 'f3', icon: Palette, detail: 'featureMuralDesc' },
  { title: 'f4', icon: BookOpen },
  { title: 'f5', icon: TextCursorInput },
  { title: 'originsTitle', icon: Globe2 },
] as const;

function FolioMark() {
  return <svg className="premium-folio-mark" viewBox="0 0 112 91" fill="none" aria-hidden="true" focusable="false">
    <path className="folio-orbit" d="M56 4 104 45.5 56 87 8 45.5Z" strokeWidth=".8" />
    <path className="folio-orbit" d="M56 11 95 45.5 56 80 17 45.5Z" strokeWidth=".65" strokeDasharray="1.5 3" />
    <path className="folio-page" d="M56 28c-9-6-19-8-31-6v36c12-2 22 0 31 6 9-6 19-8 31-6V22c-12-2-22 0-31 6Z" strokeWidth="1.5" strokeLinejoin="round" />
    <path className="folio-ink" d="M56 28v36M30 30c8-1 15 1 21 4m-21 4c8-1 15 1 21 4m-21 4c8-1 15 1 21 4m31-20c-8-1-15 1-21 4m21 4c-8-1-15 1-21 4m21 4c-8-1-15 1-21 4" strokeWidth="1.15" strokeLinecap="round"/>
    <path className="folio-ink" d="M22 28v34c13-2 25 1 34 7 9-6 21-9 34-7V28M56 15v7m-3.5-3.5h7M94 70v7m-3.5-3.5h7M18 11v7m-3.5-3.5h7" strokeWidth="1.05" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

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
    <dialog ref={dialog} aria-labelledby="upgrade-title" className="premium-offer-dialog premium-offer-dialog--v2"
      onCancel={(e) => { e.preventDefault(); setUpgradeOpen(false); }}
      onClick={(e) => { if(e.target === e.currentTarget) setUpgradeOpen(false); }}>
      <article className="premium-offer-card premium-offer-card--v2">
        <div className="premium-offer-bar">
          <span className="premium-offer-brand"><Diamond size={19} strokeWidth={1.6} aria-hidden="true"/> LEGACYCHAIN</span>
          <button type="button" className="premium-offer-close" aria-label={t('close',lang)} onClick={() => setUpgradeOpen(false)}>
            <X size={22} aria-hidden="true"/>
          </button>
        </div>
        <div className="premium-offer-layout">
          <header className="premium-offer-header">
            <div className="premium-offer-heading">
              <div className="premium-offer-founder">{t('upgradeTitle', lang).replace(/^✦\s*/, '')}</div>
              <h2 id="upgrade-title">{t('premiumLandingTitle', lang)}</h2>
              <p>{t('premiumLandingDesc', lang)}</p>
            </div>
            <FolioMark />
          </header>
          <div className="premium-offer-price">
            <bdi>{new Intl.NumberFormat(lang,{style:'currency',currency:'EUR'}).format(9.99)}</bdi>
            <p>{t('premiumLifetimeClarification', lang)}</p>
          </div>
          <ul className="premium-offer-features">
            {FEATS.map(({ title, icon: Icon, ...feature }) => (
              <li key={title}>
                <span className="premium-offer-feature-icon"><Icon size={20} strokeWidth={1.65} aria-hidden="true"/></span>
                <div>
                  <span className="premium-offer-feature-title">{t(title,lang)}</span>
                  {'detail' in feature && <span className="premium-offer-feature-detail">{t(feature.detail, lang)}</span>}
                </div>
              </li>
            ))}
          </ul>
          <div className="premium-offer-action">
            {session ? (
              <button type="button" className="premium-offer-cta" onClick={purchasePremium} disabled={premiumCheckoutLoading} aria-busy={premiumCheckoutLoading}>
                {premiumCheckoutLoading ? t('checkoutStarting', lang) : t('unlockBtn', lang)}
              </button>
            ) : (
              <div className="premium-offer-account">
                <p>{t('loginForPremium',lang)}</p>
                <button type="button" className="premium-offer-google" onClick={() => void loginWithGoogle()}>
                  <span aria-hidden="true">G</span>{t('googleLogin',lang)}
                </button>
              </div>
            )}
            {premiumCheckoutError && <p className="premium-offer-error" role="alert">{premiumCheckoutError}</p>}
          </div>
          <div className="premium-offer-trust">
            <strong><ShieldCheck size={19} aria-hidden="true"/>{t('securePayment',lang)}</strong>
            <div><span><LockKeyhole size={15} aria-hidden="true"/> {t('encryptedCheckout',lang)}</span><span>{t('poweredByStripe',lang)}</span></div>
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
