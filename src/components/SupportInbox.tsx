import { useEffect, useRef, useState } from 'react';
import { Inbox } from 'lucide-react';
import { t } from '@/lib/i18n';
import french from '@/lib/locales/fr.json';
const frenchDictionary: Record<string, string> = french;

const labels = { new: 'Nouveau', reviewing: 'En cours', resolved: 'Résolu', closed: 'Clôturé' };
type Status = keyof typeof labels;
type Report = { id: string; created_at: string; category: string; severity: string; status: Status };
type Detail = {
  id: string; description: string; contactEmail: string | null; language: string;
  replyMode: 'disabled' | 'test' | 'live';
};
type Reply = { text: string; state: 'editing' | 'confirming' | 'sending' | 'sent' | 'unknown' | 'stale'; error?: string };
const emptyReply: Reply = { text: '', state: 'editing' };
const testRecipient = 'mascarl3131@gmail.com';
const replyLimit = 3000;
function replyKey(detail: Detail) {
  return JSON.stringify([detail.id, detail.contactEmail]);
}
const endpoint = '/api/admin-premium-preview?action=support';
const options = Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>);
const controls = { display: 'flex', alignItems: 'center', gap: '.6rem' };

export default function SupportInbox({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Status>('new');
  const [page, setPage] = useState(0);
  const [reports, setReports] = useState<Report[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [nextStatus, setNextStatus] = useState<Status>('new');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // Drafts stay in memory and only reappear for the same ticket and contact.
  const [replies, setReplies] = useState<Record<string, Reply>>({});
  const sending = useRef(false);
  const reply = detail ? replies[replyKey(detail)] ?? emptyReply : emptyReply;
  const message = reply.text.trim();
  const canReply = detail?.contactEmail && (detail.replyMode === 'live'
    || (detail.replyMode === 'test' && detail.contactEmail.toLowerCase() === testRecipient));
  const locked = busy || reply.state === 'sending';
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  const updateReply = (ticket: Detail, value: Reply) => {
    setReplies(previous => ({ ...previous, [replyKey(ticket)]: value }));
  };

  const sendReply = async (report: Report) => {
    if (!detail || report.id !== detail.id || report.status !== 'reviewing' || !canReply || sending.current
      || reply.state !== 'confirming' || !message || message.length > replyLimit) return;
    sending.current = true;
    const controller = new AbortController();
    pending.current = controller;
    updateReply(detail, { text: reply.text, state: 'sending' });
    try {
      const response = await fetch(endpoint, {
        method: 'POST', cache: 'no-store', signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: report.id, expectedStatus: 'reviewing', reply: message }),
      });
      if (response.status !== 200 || (await response.json())?.ok !== true) throw response.status;
      updateReply(detail, { text: '', state: 'sent' });
    } catch (code) {
      if (controller.signal.aborted) return;
      const error = code === 409 ? 'Demande modifiée ou retirée. Actualisez la liste avant de répondre.'
        : code === 401 || code === 403 ? 'Envoi refusé. Vérifiez vos droits et le destinataire.'
        : code === 503 ? 'Envoi indisponible. Vérifiez la configuration de la messagerie.'
        : code === 400 ? 'Réponse refusée. Vérifiez le contenu du message.'
        : '';
      updateReply(detail, {
        text: reply.text, state: code === 409 ? 'stale' : error ? 'editing' : 'unknown',
        error: error || 'Envoi incertain. Vérifiez si le message est parti avant de réessayer pour éviter un doublon.',
      });
    } finally {
      sending.current = false;
    }
  };

  const run = async (status: Status, index: number, report?: Report | string, change?: Status) => {
    if (sending.current) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    setBusy(true);
    setError('');
    setNotice('');
    setDetail(null);
    try {
      if (report !== undefined) {
        const response = await fetch(endpoint, {
          method: change ? 'PATCH' : 'POST', cache: 'no-store', headers, signal,
          body: JSON.stringify(typeof report === 'string' ? { id: report }
            : { id: report.id, expectedStatus: report.status, status: change }),
        });
        if (!response.ok) throw response.status;
        const result = await response.json();
        if (signal.aborted) return;
        if (typeof report === 'string') {
          setReports([result.report]);
          setFilter(result.report.status);
          setPage(0);
          setHasMore(false);
          setNotice('Référence trouvée. Actualisez pour revenir à la liste.');
          return;
        }
        if (!change) {
          const ticket: Detail = { ...result, id: report.id };
          const previous = replies[replyKey(ticket)];
          if (previous?.state === 'stale' || previous?.state === 'confirming') {
            updateReply(ticket, { text: previous.text, state: 'editing' });
          }
          setNextStatus(report.status);
          setDetail(ticket);
          return;
        }
        setNotice(`Statut enregistré · ${labels[change]}`);
      }
      setFilter(status);
      setPage(index);
      setReports([]);
      setHasMore(false);
      const response = await fetch(`${endpoint}&status=${status}&page=${index}`, { headers, signal, cache: 'no-store' });
      if (!response.ok) throw response.status;
      const result = await response.json();
      if (signal.aborted) return;
      setReports(result.reports);
      setHasMore(result.hasMore);
    } catch (code) {
      if (signal.aborted) return;
      setReports([]);
      setHasMore(false);
      setError(code === 400 || code === 404 ? 'Référence incorrecte ou introuvable.'
        : code === 409 ? 'Demande modifiée ou retirée. Actualisez la liste.'
        : code === 401 || code === 403 ? 'Accès au support refusé.'
        : 'Support indisponible. Actualisez la liste pour vérifier le statut.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const toggle = () => {
    if (!open) void run('new', 0);
    else {
      pending.current?.abort();
      setReports([]);
      setDetail(null);
    }
    setOpen(!open);
  };

  return (
    <section className="glass-card" style={{ marginBottom: '1.5rem', fontSize: '.8rem', lineHeight: 1.55 }}>
      <div style={controls}>
        <Inbox size={18} color="#00FFD1" />
        <h2 style={{ flex: 1 }}>Support client</h2>
        <button type="button" className="btn-sec" onClick={toggle} disabled={reply.state === 'sending'} aria-expanded={open}>{open ? 'Masquer' : 'Ouvrir'}</button>
      </div>
      {open && (
        <div style={{ marginTop: '.8rem', display: 'grid', gap: '.75rem' }}>
          <form style={controls} onSubmit={event => {
            event.preventDefault();
            const id = String(new FormData(event.currentTarget).get('reference')).trim();
            event.currentTarget.reset();
            void run(filter, 0, id);
          }}>
            <input className="form-input" name="reference" required autoComplete="off" maxLength={36}
              aria-label="Référence du signalement" placeholder="Référence complète" />
            <button type="submit" className="btn-sec" disabled={locked}>Rechercher</button>
          </form>
          <div style={controls}>
            <select className="form-select" aria-label="Filtrer par statut" disabled={locked} value={filter}
              onChange={event => void run(event.target.value as Status, 0)}>{options}</select>
            <button type="button" className="btn-sec" disabled={locked} onClick={() => void run(filter, page)}>Actualiser</button>
          </div>
          <div role="status">
            {notice && <p>{notice}</p>}
            {busy ? 'Chargement…' : error || (reports.length ? reports.length > 1 && 'Demandes les plus anciennes en premier' : 'Aucune demande pour ce statut.')}
          </div>
          {reports.map(report => {
            const selected = detail?.id === report.id;
            const categoryKey = 'bugCategory' + report.category[0].toUpperCase() + report.category.slice(1);
            const category = frenchDictionary[categoryKey] || t(categoryKey, 'en');
            const severityKey = 'bugSeverity' + report.severity[0].toUpperCase() + report.severity.slice(1);
            const severity = frenchDictionary[severityKey] || t(severityKey, 'en');
            return (
              <article key={report.id} style={{ borderTop: '1px solid #ffffff26', paddingTop: '.7rem', minWidth: 0 }}>
                <button type="button" aria-expanded={selected} disabled={locked}
                  style={{ width: '100%', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
                  onClick={() => selected ? setDetail(null) : void run(filter, page, report)}>
                  <strong>{category}</strong>
                  <span style={{ color: ['blocking', 'high'].includes(report.severity) ? '#FFB347' : '#00FFD1' }}> · {severity}</span>
                  <div>{new Date(report.created_at).toLocaleString('fr-FR')} · {selected ? 'Replier' : 'Consulter'}</div>
                </button>
                {selected && (
                  <div style={{ display: 'grid', gap: '.65rem', marginTop: '.6rem', overflowWrap: 'anywhere' }}>
                    <small>Référence · {report.id}</small>
                    <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{detail.description}</p>
                    <span>Langue · {detail.language}</span>
                    {detail.contactEmail ? <>
                      {reply.state !== 'sending' && (
                        <a style={{ color: '#00FFD1' }} href={`mailto:${detail.contactEmail}`}>Préparer un e-mail à {detail.contactEmail}</a>
                      )}
                      {report.status !== 'reviewing' ? <span>Pour répondre ici, passez la demande au statut « En cours ».</span>
                        : !canReply ? <span>{detail.replyMode === 'test' ? 'Mode test · Envoi réservé à l’adresse administrateur.' : 'Envoi direct désactivé.'}</span>
                        : reply.state === 'sent' ? <p role="status">Réponse acceptée pour envoi.</p>
                        : <div style={{ display: 'grid', gap: '.5rem', minWidth: 0 }}>
                          {detail.replyMode === 'test' && <strong>Mode test · Envoi à l’administrateur</strong>}
                          {reply.state === 'confirming' || reply.state === 'sending' ? <>
                            <strong>Destinataire · {detail.contactEmail}</strong>
                            <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>{message}</p>
                            <div style={{ ...controls, flexWrap: 'wrap' }}>
                              <button type="button" className="btn-sec" disabled={locked}
                                onClick={() => updateReply(detail, { text: reply.text, state: 'editing' })}>Modifier</button>
                              <button type="button" className="btn-sec" disabled={locked}
                                onClick={() => void sendReply(report)}>{locked ? 'Envoi…' : 'Confirmer l’envoi'}</button>
                            </div>
                          </> : <>
                            <label>Votre réponse
                              <textarea className="form-textarea" dir="auto" rows={5} maxLength={replyLimit} autoComplete="off"
                                value={reply.text} readOnly={reply.state !== 'editing'} aria-describedby="support-reply-help"
                                onChange={event => updateReply(detail, { state: 'editing', text: event.target.value })} />
                            </label>
                            <small id="support-reply-help">{reply.text.length} / {replyLimit} · Texte brut · Brouillon temporaire</small>
                            {reply.error && <p role="alert">{reply.error}</p>}
                            {reply.state === 'unknown'
                              ? <button type="button" className="btn-sec"
                                onClick={() => updateReply(detail, { text: reply.text, state: 'editing' })}>J’ai vérifié, le message n’est pas parti</button>
                              : <button type="button" className="btn-sec" disabled={!message || message.length > replyLimit || reply.state === 'stale'}
                                onClick={() => updateReply(detail, { text: reply.text, state: 'confirming' })}>Vérifier la réponse</button>}
                          </>}
                        </div>}
                    </> : <span>Aucune adresse de réponse utilisable.</span>}
                    <div style={controls}>
                      <select className="form-select" aria-label="Statut de la demande" value={nextStatus} disabled={locked}
                        onChange={event => setNextStatus(event.target.value as Status)}>{options}</select>
                      <button type="button" className="btn-sec" disabled={locked || nextStatus === report.status}
                        onClick={() => void run(filter, reports.length === 1 && !hasMore ? Math.max(0, page - 1) : page, report, nextStatus)}>
                        Enregistrer
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
          {(page > 0 || hasMore) && (
            <div style={{ ...controls, justifyContent: 'space-between' }}>
              <button type="button" className="btn-sec" disabled={locked || !page} onClick={() => void run(filter, page - 1)}>Précédent</button>
              <span>{page + 1}</span>
              <button type="button" className="btn-sec" disabled={locked || !hasMore} onClick={() => void run(filter, page + 1)}>Suivant</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
