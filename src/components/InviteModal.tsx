import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Plus, ShieldCheck, X, UsersRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';

type FamilyMembership = {
  role: string;
  family: { id: string; name: string; owner_id: string; created_at: string };
};

export default function InviteModal() {
  const { inviteOpen, setInviteOpen, familyName, lang, session, activeFamilyId, setActiveFamilyId, loginWithGoogle } = useStore();
  const inviteDialog = useRef<HTMLDialogElement>(null);
  const [families, setFamilies] = useState<FamilyMembership[]>([]);
  const [selectedFamilyId, setSelectedFamilyId] = useState('');
  const [newFamilyName, setNewFamilyName] = useState(familyName);
  const [inviteEmail, setInviteEmail] = useState('');
  const [role, setRole] = useState('member');
  const [link, setLink] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const node = inviteDialog.current;
    if (!inviteOpen || !node) return;
    node.showModal();
    return () => node.close();
  }, [inviteOpen]);

  useEffect(() => {
    if (!inviteOpen || !session) return;
    let active = true;
    setLoading(true);
    fetch('/api/families', { headers: { Authorization: `Bearer ${session.access_token}` } })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || t('familyActionError', lang));
        if (!active) return;
        setFamilies(data.families || []);
        const preferred = activeFamilyId || data.families?.[0]?.family?.id || '';
        setSelectedFamilyId(preferred);
      })
      .catch(reason => { if(active) setError(reason.message); })
      .finally(() => { if(active) setLoading(false); });
    return () => { active = false; };
  }, [activeFamilyId, inviteOpen, lang, session]);

  if (!inviteOpen) return null;

  const request = async (body: Record<string, unknown>) => {
    if (!session) throw new Error(t('familyLoginRequired', lang));
    const response = await fetch('/api/families', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || t('familyActionError', lang));
    return data;
  };

  const createFamily = async () => {
    setLoading(true); setError(''); setLink('');
    try {
      const data = await request({ action: 'create', name: newFamilyName.trim() });
      setFamilies(items => [...items, { role: data.role, family: data.family }]);
      setSelectedFamilyId(data.family.id);
      setActiveFamilyId(data.family.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('familyActionError', lang));
    } finally { setLoading(false); }
  };

  const createInvite = async () => {
    setLoading(true); setError(''); setLink('');
    try {
      const data = await request({ action: 'invite', familyId: selectedFamilyId, email: inviteEmail.trim(), role });
      setLink(data.inviteUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('familyActionError', lang));
    } finally { setLoading(false); }
  };

  const whatsappInviteLink = () => {
    if (!link) return '';
    const url = new URL(link);
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (fragment.has('familyInvite')) {
      fragment.set('joinSource','whatsapp');
      url.hash = fragment.toString();
    } else url.searchParams.set('joinSource','whatsapp');
    return url.toString();
  };

  return (
    <dialog ref={inviteDialog} className="invite-workspace-dialog" aria-labelledby="invite-family-title" onCancel={event => {event.preventDefault();setInviteOpen(false);}} onClick={event => {if(event.target===event.currentTarget)setInviteOpen(false);}}>
      <div
        className="invite-family-modal invite-workspace-card"
      >
        <button className="invite-family-close" type="button" aria-label={t('close',lang)} onClick={() => setInviteOpen(false)}><X size={22} aria-hidden="true"/></button>
        <div className="feature-preview-mark"><UsersRound size={29} strokeWidth={1.5} aria-hidden="true"/></div>
        <h2 id="invite-family-title" className="interior-title">{t('inviteTitle',lang)}</h2>
        <p style={{ fontSize: '.85rem', color: 'var(--text-muted)', marginBottom: '1rem', lineHeight: 1.7 }}>{t('familyIdExplanation', lang)}</p>

        {!session ? <div className="premium-offer-account"><p>{t('familyLoginRequired',lang)}</p><button type="button" className="premium-offer-google" onClick={() => void loginWithGoogle()}><span aria-hidden="true">G</span>{t('googleLogin',lang)}</button></div> : (
          <>
            {!families.length && !loading && (
              <div style={{ padding: '.75rem', border: '1px solid rgba(255,179,71,.18)', borderRadius: 9, background: 'rgba(255,179,71,.04)', marginBottom: '.75rem' }}>
                <div style={{ color: '#FFB347', fontSize: '.85rem', marginBottom: '.45rem' }}>{t('createFirstFamily', lang)}</div>
                <div style={{ display: 'flex', gap: '.4rem' }}>
                  <input className="form-input" value={newFamilyName} onChange={event => setNewFamilyName(event.target.value)} placeholder={t('familyNameLabel', lang)} />
                  <button className="btn-sec" onClick={() => void createFamily()} disabled={loading || !newFamilyName.trim()} aria-label={t('createFamily', lang)}><Plus size={15} /></button>
                </div>
              </div>
            )}
            {families.length > 0 && (
              <>
                <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '.85rem', marginBottom: '.6rem' }}>{t('selectFamily', lang)}
                  <select disabled={loading} className="form-select" value={selectedFamilyId} onChange={event => { setSelectedFamilyId(event.target.value); setActiveFamilyId(event.target.value); setLink(''); }} style={{ marginTop: '.3rem' }}>
                    {families.map(item => <option key={item.family.id} value={item.family.id}>{item.family.name} · {item.role}</option>)}
                  </select>
                </label>
                <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '.85rem', marginBottom: '.6rem' }}>{role === 'admin' ? (lang === 'fr' ? 'E-MAIL OBLIGATOIRE POUR UN ADMINISTRATEUR' : 'ADMIN EMAIL REQUIRED') : t('inviteEmailOptional', lang)}
                  <input className="form-input" type="email" disabled={loading} value={inviteEmail} onChange={event => { setInviteEmail(event.target.value); setLink(''); }} placeholder="name@gmail.com" style={{ marginTop: '.3rem' }} />
                </label>
                <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '.85rem', marginBottom: '.7rem' }}>{t('familyRole', lang)}
                  <select className="form-select" disabled={loading} value={role} onChange={event => { setRole(event.target.value); setLink(''); }} style={{ marginTop: '.3rem' }}>
                    <option value="member">{t('familyRoleMember', lang)}</option>
                    <option value="admin">{t('familyRoleAdmin', lang)}</option>
                    <option value="child">{t('familyRoleChild', lang)}</option>
                  </select>
                </label>
                <button className="btn-primary" onClick={() => void createInvite()} disabled={loading || !selectedFamilyId || (role === 'admin' && !inviteEmail.trim())}><ShieldCheck size={14} style={{ display: 'inline', marginRight: 6 }} />{t('generateSecureInvite', lang)}</button>
              </>
            )}
          </>
        )}

        {link && <div style={{ background: 'rgba(0,255,209,0.05)', border: '1px solid rgba(0,255,209,0.13)', borderRadius: 6, padding: '0.55rem 0.75rem', fontSize: '.85rem', color: '#00FFD1', margin: '0.7rem 0 0.65rem', display: 'flex', alignItems: 'center', gap: '0.4rem', overflow: 'hidden' }}>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link}</span>
          <button type="button" aria-label={t('copy',lang)} onClick={() => navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {})} className="btn-sec" style={{ flexShrink: 0, padding: '0.25rem 0.52rem' }}>{copied ? <Check size={13} /> : <Copy size={13} />}</button>
        </div>}
        {link && <button onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`${t('inviteTitle', lang)} ${whatsappInviteLink()}`)}`, '_blank', 'noopener,noreferrer')} style={{ width: '100%', background: 'rgba(37,211,102,0.07)', border: '1px solid rgba(37,211,102,0.18)', color: '#25d366', fontFamily: "'DM Mono',monospace", fontSize: '.85rem', padding: '0.6rem', borderRadius: 8, cursor: 'pointer', marginBottom: '0.5rem' }}>WhatsApp</button>}
        {error && <div role="alert" style={{ color: 'var(--danger)', fontSize: '.85rem', marginTop: '.55rem' }}>{error}</div>}
      </div>
    </dialog>
  );
}
