import { useRef, useState, type FormEvent } from 'react';
import { FileLock2, X } from 'lucide-react';
import { createBackup, restoreBackup } from '@/lib/backup';
import { useStore } from '@/lib/store';
import { useOnline } from '@/lib/connectivity';

const errors = {
  PASSWORD: ['Choisis un mot de passe de 12 caractères minimum.', 'Use at least 12 characters for your password.'],
  MISMATCH: ['Les mots de passe ne correspondent pas.', 'The passwords do not match.'],
  FILE: ['Sélectionne un fichier .legacychain.', 'Choose a .legacychain file.'],
  EMPTY: ['Aucune donnée locale à sauvegarder pour cette famille.', 'No local data to back up for this family.'],
  INVALID: ['Mot de passe incorrect ou sauvegarde invalide pour ce compte et cette famille.', 'Incorrect password or invalid backup for this account and family.'],
  CONFLICT: ['Des données existent déjà. Rien n’a été remplacé. Utilise un appareil ou un profil de navigateur vierge.', 'Data already exists. Nothing was replaced. Use a fresh device or browser profile.'],
  SIZE: ['La sauvegarde dépasse la limite de 64 Mio.', 'The backup exceeds the 64 MiB limit.'],
  STORAGE: ['Stockage indisponible. Vérifie l’espace libre et réessaie.', 'Storage unavailable. Check the free space and try again.'],
  NETWORK: ['Vérification interrompue. Vérifie ta connexion puis réessaie.', 'Verification interrupted. Check your connection and retry.'],
  SESSION: ['Reconnecte-toi au même compte et sélectionne la même famille.', 'Sign back in to the same account and select the same family.'],
  PENDING: ['Attends la fin des envois et de la synchronisation de l’arbre et du parcours, puis réessaie.', 'Wait for uploads, family tree and journey changes to sync, then try again.'],
  UNKNOWN: ['Opération impossible. Réessaie depuis un navigateur à jour.', 'Operation failed. Try again in an up-to-date browser.'],
};

function download(blob: Blob) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = 'LegacyChain-' + new Date().toISOString().slice(0, 10) + '.legacychain';
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

const control = {
  width: '100%', minWidth: 0, border: '1px solid var(--menu-border)', borderRadius: 8,
  background: 'var(--menu-bg-soft)', padding: '.45rem', color: 'var(--menu-text)',
};

export default function DeviceBackup({ userId, familyId }: { userId: string; familyId: string }) {
  const { lang, familyName, familyVerified } = useStore();
  const online = useOnline();
  const fr = lang === 'fr';
  const title = fr ? 'Sauvegarde et restauration' : 'Backup and restore';
  const dialog = useRef<HTMLDialogElement>(null);
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [restored, setRestored] = useState(false);
  const [error, setError] = useState<keyof typeof errors | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  function clearFeedback() {
    setError(null);
    setDownloaded(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !familyVerified) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password'));
    const file = data.get('backup');
    clearFeedback();
    if (restoring && (!(file instanceof File) || !file.name)) return setError('FILE');
    if (Array.from(password.trim()).length < 12) return setError('PASSWORD');
    if (!restoring && password !== data.get('confirm')) return setError('MISMATCH');

    // Keep the file selection during a token refresh but commit only while verified.
    const current = () => !!dialog.current?.open && form.isConnected && dialog.current.dataset.verified === 'true';
    setBusy(true);
    try {
      if (restoring) {
        await restoreBackup(userId, familyId, password, file as File, current);
        form.reset();
        setRestored(true);
        if (navigator.onLine && current()) window.location.reload();
      } else {
        const blob = await createBackup(userId, familyId, password);
        if (!current()) return;
        download(blob);
        form.reset();
        setDownloaded(true);
      }
    } catch (reason) {
      const code = reason instanceof Error ? reason.message : '';
      setError(Object.hasOwn(errors, code) ? code as keyof typeof errors : 'UNKNOWN');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" data-testid="backup-open" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}
      style={{ ...control, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.4rem', fontSize: '.78rem', color: 'var(--menu-active)', marginBottom: '.45rem' }}>
      <FileLock2 size={18} aria-hidden="true" style={{ flexShrink: 0 }} /> {title}
    </button>
    <dialog ref={dialog} data-verified={familyVerified} aria-labelledby="backup-title" lang={fr ? 'fr' : 'en'} dir="ltr"
      className="backdrop:bg-black/60"
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={() => {
        dialog.current?.querySelector('form')?.reset();
        clearFeedback();
        setRestoring(false);
      }}
      style={{ width: 'min(26rem, 94vw)', maxHeight: '90dvh', margin: 'auto', padding: '1rem', borderRadius: 16,
        background: 'var(--menu-bg)', color: 'var(--menu-text)', border: '1px solid var(--menu-border)',
        fontSize: '.86rem', lineHeight: 1.4, overflowY: 'auto', overscrollBehavior: 'contain' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 id="backup-title" className="font-display" style={{ fontSize: '1.08rem', fontWeight: 700 }}>{title}</h2>
        <button type="button" aria-label={fr ? 'Fermer' : 'Close'} disabled={busy} onClick={() => dialog.current?.close()}
          style={{ minWidth: 44, display: 'grid', placeItems: 'center' }}><X size={20} /></button>
      </div>
      <div style={{ color: 'var(--menu-accent)', overflowWrap: 'anywhere' }}>{familyName}</div>
      <p style={{ marginBlock: '.65rem' }}>{fr
        ? 'Tes souvenirs synchronisés reviennent en te reconnectant au même compte dans la même famille.'
        : 'Your synced memories return when you sign in to the same account and select the same family.'}</p>
      {restored ? <>
        <p role="status" data-testid="backup-restored">{fr
          ? 'Restauration terminée sur cet appareil. Recharge l’application dès que la connexion revient.'
          : 'Restored on this device. Reload the app when your connection returns.'}</p>
        <button type="button" style={control} disabled={!online} onClick={() => window.location.reload()}>
          {fr ? 'Recharger' : 'Reload'}
        </button>
      </> : <>
      <div style={{ display: 'flex', gap: '.4rem' }}>
        {[false, true].map(mode => <button key={String(mode)} type="button" aria-pressed={restoring === mode}
          data-testid={mode ? 'backup-import-mode' : 'backup-export-mode'} disabled={busy}
          onClick={() => { setRestoring(mode); clearFeedback(); }}
          style={{ ...control, ...(restoring === mode && { borderColor: 'var(--menu-active)', color: 'var(--menu-active)', fontWeight: 700 }) }}>
          {mode ? (fr ? 'Restaurer' : 'Restore') : (fr ? 'Sauvegarder' : 'Back up')}
        </button>)}
      </div>
      <form key={String(restoring)} onSubmit={submit} noValidate onChange={clearFeedback}
        style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '.7rem', marginTop: '.7rem' }}>
        {restoring ? <>
          <p>{fr ? 'Sur le nouveau téléphone, ouvre ta sauvegarde. Aucun remplacement ni envoi automatique. L’application se rechargera.'
            : 'Open your backup on the new phone. Nothing will be overwritten or sent automatically. The app will reload.'}</p>
          <label>{fr ? 'Fichier .legacychain' : '.legacychain file'}
            <input type="file" name="backup" data-testid="backup-file" required disabled={busy} style={control} />
          </label>
        </> : <>
          <p role="note" style={{lineHeight:1.5}}><strong>{fr ? 'Sauvegarde locale uniquement.' : 'Local backup only.'}</strong>{' '}
            {fr ? 'Ce fichier ne contient pas les capsules déjà envoyées. Pour le restaurer, il faut le même compte, la même famille et le mot de passe du fichier.'
              : 'This file excludes submitted capsules. Restoring it requires the same account, family and file password.'}</p>
          <p>{fr ? 'Le fichier chiffré contient les brouillons locaux de message et de livre, les médias du brouillon, le mur, les origines, l’atlas privé, les défis et le pacte.'
            : 'The encrypted file covers local message and book drafts, draft attachments, the wall, origins, private atlas, challenges and pact.'}</p>
          <p style={{ color: 'var(--menu-active)' }}>{fr
            ? 'Avant toute perte, copie le fichier hors du téléphone. Garde le mot de passe à part. Il est irrécupérable.'
            : 'Before you lose your phone, copy the file elsewhere. Keep the password separately. It cannot be recovered.'}</p>
        </>}
        <label>{fr ? 'Mot de passe du fichier (12 caractères min.)' : 'File password (12 characters minimum)'}
          <input type="password" name="password" data-testid="backup-password" autoComplete={restoring ? 'off' : 'new-password'}
            required minLength={12} disabled={busy} style={{ ...control, fontSize: '1rem' }} />
        </label>
        {!restoring && <label>{fr ? 'Confirme le mot de passe' : 'Confirm password'}
          <input type="password" name="confirm" data-testid="backup-confirm" autoComplete="new-password"
            required disabled={busy} style={{ ...control, fontSize: '1rem' }} />
        </label>}
        {error && <p role="alert" data-testid="backup-error" data-code={error} style={{ color: 'var(--menu-active)' }}>
          {errors[error][fr ? 0 : 1]}
        </p>}
        {downloaded && <p role="status" data-testid="backup-success" style={{ color: 'var(--menu-accent)' }}>
          {fr ? 'Téléchargement lancé. Vérifie le fichier et copie-le hors du téléphone.' : 'Download started. Check the file and copy it off your phone.'}
        </p>}
        {!familyVerified && <p role="status">{fr ? 'Connexion nécessaire pour vérifier la famille.' : 'Connect to verify this family.'}</p>}
        <button type="submit" data-testid="backup-submit" disabled={busy || !familyVerified}
          style={{ ...control, fontWeight: 700, background: 'var(--menu-active)', color: 'var(--menu-bg)', opacity: busy ? .7 : 1 }}>
          {busy ? (fr ? 'En cours…' : 'Working…') : restoring ? (fr ? 'Restaurer et recharger' : 'Restore and reload')
            : (fr ? 'Télécharger la sauvegarde' : 'Download backup')}
        </button>
      </form>
      </>}
    </dialog>
  </>;
}
