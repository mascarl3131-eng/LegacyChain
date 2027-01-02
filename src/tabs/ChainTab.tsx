import { useEffect, useState, useRef } from 'react';
import { Camera, Check, ChevronDown, Edit2, FileText, Image, LockKeyhole, Mic, Plus, RotateCcw, Search, Trash2, Video, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useOnline } from '@/lib/connectivity';
import { useMessageDraft } from '@/lib/messageSync';
import { t } from '@/lib/i18n';
import { extension, type Kind, MAX_MEDIA_BYTES } from '@/lib/messageMediaDraft';
import { isBanned } from '@/lib/messageFilter.mjs';
import UnlockYearPicker from '@/components/UnlockYearPicker';
import MessageMedia from '@/components/MessageMedia';
import CapsuleCover from '@/components/CapsuleCover';
import { capsulePresentation } from '@/lib/capsulePresentation';
import AudioPlayer from '@/components/AudioPlayer';
import './family-album-v2.css';

const EMOJIS = ['hope', 'love', 'wisdom', 'memory', 'warning'];
const VIDEO_MIME_TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

function getSupportedVideoMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  return VIDEO_MIME_TYPES.find(type => MediaRecorder.isTypeSupported(type)) || '';
}

export default function ChainTab() {
  const { lang, user, session, premium, familyName, activeFamilyId, familyVerified, msgs, addMsg, setMsgs, setImmersiveMsg, setUpgradeOpen, setShowSubmitAnim, showNotif } = useStore();
  const online = useOnline();
  const [isVideoRecording, setIsVideoRecording] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [startingCapture, setStartingCapture] = useState(false);
  const { draft, edit, clear, queue, cancel, pending, local, failed, status, started,
    attach, photo, audio, video, savingMedia, mediaFailed, retryMedia, discardMedia, missing } =
    useMessageDraft(isRecording || isVideoRecording || startingCapture);
  const { msgType, msgText, babyName, babyDob, capName, capDate, unlockYr, emo } = draft;
  const fr = lang === 'fr';
  const messageField = useRef<HTMLTextAreaElement>(null);
  const offline = !!session && !online;
  const storageWarning = fr ? 'Impossible de sauvegarder ce brouillon sur cet appareil.' : 'Could not save this draft on this device.';
  const [modWarn, setModWarn] = useState('');
  const [mediaExpanded, setMediaExpanded] = useState(false);
  const photoData = photo.url;
  const audioPreviewUrl = audio.url;
  const videoPreviewUrl = video.url;
  const [videoSeconds, setVideoSeconds] = useState(0);
  const [recSeconds, setRecSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(false);
  const [editingMessageId, setEditingMessageId] = useState('');
  const [editingMessageText, setEditingMessageText] = useState('');
  const head = JSON.stringify(msgs.map(item => item.id));
  const [history, setHistory] = useState<{head:string; items:typeof msgs; done:boolean} | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // A new message shifts every offset. Never join pages from different polls.
  const older = history?.head === head ? history : null;
  const visibleMessages = older ? [...msgs, ...older.items] : msgs;
  const [albumQuery, setAlbumQuery] = useState('');
  const [albumFilter, setAlbumFilter] = useState<'all'|'standard'|'photo'|'audio'|'video'|'birth'|'capsule'>('all');
  const albumMessages = visibleMessages.filter(m => {
    const sealed = m.type === 'capsule' || m.lock != null;
    const matchType = albumFilter==='all' || (albumFilter==='capsule' ? sealed : albumFilter==='birth' ? m.type==='birth' : albumFilter==='photo' ? Boolean(m.photo) && !sealed : albumFilter==='audio' ? Boolean(m.audioUrl) && !sealed : albumFilter==='video' ? Boolean(m.videoUrl) && !sealed : !sealed && m.type==='standard' && !m.photo && !m.audioUrl && !m.videoUrl);
    const query = albumQuery.trim().toLocaleLowerCase(lang);
    return matchType && (!query || [m.a,String(m.y),m.baby??'',sealed?'':m.text].some(v=>v.toLocaleLowerCase(lang).includes(query)));
  });
  async function loadOlder() {
    if (!session || !activeFamilyId || !familyVerified || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const query = new URLSearchParams({ familyId: activeFamilyId, offset: String(visibleMessages.length) });
      const response = await fetch('/api/family-messages?' + query, {
        headers: { Authorization: 'Bearer ' + session.access_token }, cache: 'no-store',
      });
      if (!response.ok) throw new Error();
      const page = await response.json();
      if (!Array.isArray(page.messages)) throw new Error();
      if (!mounted.current) return;
      const known = new Set(visibleMessages.map(item => item.id));
      const additions = (page.messages as typeof msgs).filter(item => !known.has(item.id));
      setHistory({head, items: [...(older?.items ?? []), ...additions], done: page.nextOffset == null || !additions.length});
    } catch {
      if (mounted.current) showNotif(t('familyCloudError', lang), '#FF6B6B');
    } finally {
      if (mounted.current) setLoadingOlder(false);
    }
  }
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingAudioContextRef = useRef<AudioContext | null>(null);
  const recIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);

  const charMax = premium ? 500 : 300;
  const capsuleChars = msgText.length + (msgType === 'capsule' && capName.trim() ? capName.trim().length + 1 : 0);
  const showMedia = msgType !== 'capsule' || mediaExpanded || Boolean(draft.photo || draft.audio || draft.video || isRecording || isVideoRecording || startingCapture);
  const validCapsuleYear = Number.isInteger(Number(unlockYr)) && Number(unlockYr) > new Date().getUTCFullYear() && Number(unlockYr) <= 2300;
  const unavailable = !!session && (!activeFamilyId || (online && !familyVerified) || savingMedia || missing || mediaFailed || failed);

  const saveMedia = (kind: Kind, blob: Blob | null) => {
    if (blob && !extension(kind, blob)) {
      const invalid = fr ? 'Format non pris en charge ou fichier vide.' : 'Unsupported format or empty file.';
      showNotif(blob.size > MAX_MEDIA_BYTES ? t('mediaTooLarge', lang) : invalid, '#FF6B6B');
      return;
    }
    void attach(kind, blob).then(ok => { if (!ok) showNotif(storageWarning, '#FFB347'); });
  };

  const stopVideoStream = () => {
    if (liveVideoRef.current) liveVideoRef.current.srcObject = null;
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach(track => track.stop());
      videoStreamRef.current = null;
    }
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (recIntervalRef.current) clearInterval(recIntervalRef.current);
      if (videoIntervalRef.current) clearInterval(videoIntervalRef.current);
      const recorder = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      if (recorder?.state === 'recording') recorder.stop();
      const videoRecorder = videoRecorderRef.current;
      videoRecorderRef.current = null;
      if (videoRecorder?.state === 'recording') videoRecorder.stop();
      stopVideoStream();
      if (!recorder) void recordingAudioContextRef.current?.close();
    };
  }, []);

  useEffect(() => {
    const video = liveVideoRef.current;
    const stream = videoStreamRef.current;
    if (!isVideoRecording || !video || !stream) return;

    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    void video.play().catch(() => undefined);

    return () => {
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [isVideoRecording]);


  const handleSubmit = () => {
    const txt = msgText.trim();
    if (!txt || saving || pending || unavailable) return;

    if (msgType === 'capsule' && (capDate || !validCapsuleYear)) {
      setModWarn(t('capsuleChooseYear',lang));
      return;
    }
    if (msgType === 'capsule' && capName.trim() && capName.trim().length + 1 + txt.length > charMax) {
      setModWarn(t('capsuleLengthWarning',lang));
      return;
    }
    if (isBanned(txt)) {
      setModWarn(t('modBanned', lang));
      return;
    }

    if ((msgs.length >= 10 || txt.length > charMax) && !premium) {
      setUpgradeOpen(true);
      return;
    }

    if (session) {
      setModWarn('');
      if (!queue(user?.first || t('anonymous', lang))) showNotif(storageWarning, '#FFB347');
      return;
    }

    const newMsg = {
      id: Date.now().toString(),
      a: user?.first || t('anonymous', lang),
      y: new Date().getFullYear(),
      text: msgType === 'capsule' && capName.trim() ? capName.trim() + '\n' + txt : txt,
      e: emo as 'hope' | 'love' | 'wisdom' | 'memory' | 'warning',
      type: msgType as 'standard' | 'birth' | 'capsule',
      lock: unlockYr ? parseInt(unlockYr) : null,
      baby: msgType === 'birth' ? babyName || null : null,
      dy: msgType === 'birth' && babyDob ? new Date(babyDob).getFullYear() + 18 : null,
      audioUrl: null, photo: null, videoUrl: null,
      canEdit: true,
    };

    setSaving(true);
    setShowSubmitAnim(true);
    setTimeout(() => {
      clear();
      addMsg(newMsg);
      setModWarn('');
      setSaving(false);
      showNotif(t('messageSealed', lang), '#00FFD1');
    }, 700);
  };

  const toggleRecording = async () => {
    if (!isRecording && !premium) { setUpgradeOpen(true); return; }
    if (!isRecording) {
      setStartingCapture(true);
      let input: MediaStream | undefined;
      try {
        const isDesktop = window.matchMedia('(pointer: fine)').matches;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            // Desktop browser processing can need several seconds to settle,
            // which cuts off the start of a recording. The Web Audio gain below
            // already handles volume consistently on computers.
            autoGainControl: !isDesktop,
            echoCancellation: !isDesktop,
            noiseSuppression: !isDesktop,
            channelCount: 1,
          },
        });
        input = stream;
        if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
        const AudioContextClass = window.AudioContext;
        const audioContext = new AudioContextClass();
        if (audioContext.state === 'suspended') await audioContext.resume();
        const source = audioContext.createMediaStreamSource(stream);
        const gain = audioContext.createGain();
        const destination = audioContext.createMediaStreamDestination();
        gain.gain.value = 1.65;
        source.connect(gain);
        gain.connect(destination);
        recordingAudioContextRef.current = audioContext;
        // Mobile browsers can take several seconds to wake a Web Audio graph.
        // Pull one frame through the graph before starting MediaRecorder so the
        // beginning of the user's voice is not lost.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
        const recorder = new MediaRecorder(destination.stream);
        const chunks: Blob[] = [];
        recorder.ondataavailable = e => chunks.push(e.data);
        recorder.onstop = () => {
          if (mediaRecorderRef.current === recorder) {
            mediaRecorderRef.current = null;
            setIsRecording(false);
            saveMedia('audio', new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'audio/webm' }));
          }
          stream.getTracks().forEach(t => t.stop());
          destination.stream.getTracks().forEach(t => t.stop());
          void audioContext.close();
          recordingAudioContextRef.current = null;
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
        setIsRecording(true);
        setRecSeconds(0);
        recIntervalRef.current = setInterval(() => {
          setRecSeconds(s => {
            if (s >= 179) { recorder.stop(); if (recIntervalRef.current) clearInterval(recIntervalRef.current); return 180; }
            return s + 1;
          });
        }, 1000);
      } catch {
        input?.getTracks().forEach(track => track.stop());
        void recordingAudioContextRef.current?.close();
        recordingAudioContextRef.current = null;
        if (mounted.current) alert(t('microphoneDenied', lang));
      } finally { setStartingCapture(false); }
    } else {
      if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
      if (recIntervalRef.current) clearInterval(recIntervalRef.current);
    }
  };

  const deleteRecording = () => {
    saveMedia('audio', null);
    setRecSeconds(0);
  };

  const toggleVideoRecording = async () => {
    if (!isVideoRecording && !premium) { setUpgradeOpen(true); return; }
    if (!isVideoRecording) {
      setStartingCapture(true);
      try {
        stopVideoStream();
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: true,
        });
        if (!mounted.current) { stream.getTracks().forEach(track => track.stop()); return; }
        videoStreamRef.current = stream;
        const mimeType = getSupportedVideoMimeType();
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        const chunks: Blob[] = [];
        recorder.ondataavailable = event => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onstop = () => {
          if (videoRecorderRef.current !== recorder) return;
          setIsVideoRecording(false);
          const blob = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || 'video/webm' });
          saveMedia('video', blob);
          stopVideoStream();
        };
        recorder.start(250);
        videoRecorderRef.current = recorder;
        setIsVideoRecording(true);
        setVideoSeconds(0);
        videoIntervalRef.current = setInterval(() => {
          setVideoSeconds(seconds => {
            if (seconds >= 59) {
              if (recorder.state === 'recording') recorder.stop();
              if (videoIntervalRef.current) clearInterval(videoIntervalRef.current);
              return 60;
            }
            return seconds + 1;
          });
        }, 1000);
      } catch {
        setIsVideoRecording(false);
        stopVideoStream();
        if (mounted.current) alert(t('cameraDenied', lang));
      } finally { setStartingCapture(false); }
    } else {
      if (videoRecorderRef.current?.state === 'recording') videoRecorderRef.current.stop();
      if (videoIntervalRef.current) clearInterval(videoIntervalRef.current);
    }
  };

  const deleteVideoRecording = () => {
    saveMedia('video', null);
    setVideoSeconds(0);
    stopVideoStream();
    setIsVideoRecording(false);
  };

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    saveMedia('photo', file);
  };

  const replyTo = (msg: typeof msgs[0]) => {
    if (msg.type !== 'capsule' && msg.lock == null && !saving && !pending) edit({ msgText: `[↩ ${msg.a}, ${new Date().getFullYear() - msg.y}y later] ` });
  };

  const startEditMessage = (message: typeof msgs[0]) => {
    setEditingMessageId(message.id);
    setEditingMessageText(message.text);
  };

  const cancelEditMessage = () => {
    setEditingMessageId('');
    setEditingMessageText('');
  };

  const saveMessageEdit = async (message: typeof msgs[0]) => {
    const text = editingMessageText.trim();
    if (!text) return;
    if (isBanned(text)) {
      showNotif(t('modBanned', lang), '#FF6B6B');
      return;
    }

    if (session && activeFamilyId) {
      const response = await fetch('/api/family-messages', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: message.id, message: text }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        showNotif(result.error || t('familyCloudError', lang), '#FF6B6B');
        return;
      }

      const refresh = await fetch(`/api/family-messages?familyId=${encodeURIComponent(activeFamilyId)}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const refreshed = await refresh.json().catch(() => ({}));
      if (!refresh.ok) {
        showNotif(refreshed.error || t('familyCloudError', lang), '#FF6B6B');
        return;
      }
      if (!mounted.current) return;
      setMsgs(refreshed.messages || []);
      setHistory(previous => previous && { ...previous,
        items: previous.items.map(item => item.id === message.id ? { ...item, text } : item) });
    } else if (message.canEdit) {
      setMsgs(msgs.map(item => item.id === message.id ? { ...item, text } : item));
    }

    cancelEditMessage();
    showNotif(t('messageUpdated', lang), '#00FFD1');
  };

  const messageHint = fr
    ? 'Message individuel. Partagez un souvenir avec votre famille maintenant ou choisissez une année d’ouverture.'
    : 'Individual message. Share a memory with your family now or choose an opening year.';
  const capsuleHint = fr
    ? 'Vous écrivez le message. La famille pourra le lire à partir de l’année choisie. Une date future est obligatoire.'
    : 'You write the message. Your family can read it from the year you choose. A future year is required.';
  const composeDisabled = pending || saving || savingMedia || mediaFailed || isRecording || isVideoRecording || startingCapture;

  function openComposer(type: 'standard' | 'capsule') {
    const hasContent = msgText.trim() || capName.trim() || babyName || babyDob || capDate || unlockYr ||
      draft.photo || draft.audio || draft.video;
    if (type !== msgType && hasContent) {
      showNotif(fr ? 'Brouillon conservé. Pour changer de format, choisis le type de message.'
        : 'Draft preserved. Select the message type to change its format.', '#FFB347');
    } else if (type !== msgType) {
      edit({ msgType: type });
      setModWarn('');
    }
    requestAnimationFrame(() => {
      const editor = document.getElementById('family-compose');
      editor?.scrollIntoView({ block: 'start' });
      editor?.querySelector('select')?.focus({ preventScroll: true });
    });
  }

  return (
    <div>
      <header className="family-album-header">
        <div>
          <span className="family-album-kicker">{familyName} · {new Date().getFullYear()}</span>
          <h2 className="font-display interior-title">{t('chainTitle',lang)}</h2>
          <p className="family-album-subtitle">{t('albumSubtitle',lang)}</p>
        </div>
        <div className="family-album-create-actions">
          <div>
            <button type="button" className="btn-sec family-album-compose" disabled={composeDisabled}
              aria-describedby="family-message-hint" onClick={() => openComposer('standard')}>
              <Plus aria-hidden="true" size={19}/>{t('sealMsg',lang)}
            </button>
            <p id="family-message-hint" className="family-album-subtitle" lang={fr ? 'fr' : 'en'}>{messageHint}</p>
          </div>
          <div>
            <button type="button" className="family-premium-action family-album-compose" disabled={composeDisabled}
              aria-describedby="family-capsule-hint" onClick={() => openComposer('capsule')}>
              <LockKeyhole aria-hidden="true" size={18}/>{t('capsuleCreate',lang)}
            </button>
            <p id="family-capsule-hint" className="family-album-subtitle" lang={fr ? 'fr' : 'en'}>{capsuleHint}</p>
          </div>
        </div>
      </header>
      <div className="family-album-toolbar">
        <label className="family-album-search">
          <Search aria-hidden="true" size={19}/>
          <input type="search" aria-label={t('albumSearch',lang)} placeholder={t('albumSearch',lang)} value={albumQuery} onChange={e=>setAlbumQuery(e.target.value)}/>
        </label>
        <select className="form-select" aria-label={t('albumFilter',lang)} value={albumFilter} onChange={e=>setAlbumFilter(e.target.value as typeof albumFilter)}>
          {([['all','viewAllVoices'],['standard','standard'],['photo','photo'],['audio','audio'],['video','video'],['birth','birth'],['capsule','capsule']] as const).map(([id,key])=><option key={id} value={id}>{t(key,lang)}</option>)}
        </select>
      </div>
      <p className="family-album-count" role="status">{new Intl.NumberFormat(lang).format(albumMessages.length)} / {new Intl.NumberFormat(lang).format(visibleMessages.length)} · {t('albumLoaded',lang)}</p>
      {albumMessages.length===0 && <p className="family-album-empty">{t(visibleMessages.length?'albumNoMatches':'noMessages',lang)}</p>}
      <section className="family-album-timeline" aria-label={t('chainTitle',lang)}>
        {albumMessages.map((m,i) => {
          const capsule=capsulePresentation(m,lang);
          const sealed=Boolean(capsule);
          const media=m.photo?'photo':m.audioUrl?'audio':m.videoUrl?'video':'standard';
          const kind=sealed?'capsule':m.type==='birth'?'birth':media;
          const Icon=sealed?LockKeyhole:media==='photo'?Image:media==='audio'?Mic:media==='video'?Video:FileText;
          return (
          <div key={m.id} className="chain-timeline-item album-timeline-item">
            {i < albumMessages.length-1 && <span className="album-timeline-line" aria-hidden="true"/>}
            <span className="chain-timeline-dot album-timeline-date" aria-hidden="true"><Icon size={16} strokeWidth={1.8}/></span>
            <article className="glass-card chain-message-card family-memory-card" data-memory-kind={kind}>
              <header className="family-memory-header chain-message-meta">
                <div className="family-memory-avatar" aria-hidden="true">{Array.from(m.a.trim())[0]?.toLocaleUpperCase(lang)||'L'}</div>
                <div className="family-memory-person">
                  <strong>{m.a}</strong>
                  <span>{m.y} · {t(kind,lang)}</span>
                </div>
                <span className="family-memory-emotion">{t(`e${m.e.charAt(0).toUpperCase() + m.e.slice(1)}`,lang)}</span>
              </header>
              {m.type==='birth' && m.baby && <p className="family-memory-birth">{m.baby} · {m.dy||'—'}</p>}
              {editingMessageId === m.id ? (
                <div style={{ margin: '.65rem 0' }}>
                  <textarea aria-label={t('editMessage',lang)} className="form-textarea" value={editingMessageText} onChange={event => setEditingMessageText(event.target.value)} maxLength={500} rows={4} />
                  <div style={{ textAlign: 'right', fontSize: '.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    {editingMessageText.length}/500
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.45rem', marginTop: '.45rem' }}>
                    <button type="button" className="btn-primary" onClick={() => void saveMessageEdit(m)} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.35rem' }}>
                      <Check size={13} /> {t('saveMessage', lang)}
                    </button>
                    <button type="button" className="btn-sec" onClick={cancelEditMessage} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.35rem' }}>
                      <X size={13} /> {t('cancelEdit', lang)}
                    </button>
                  </div>
                </div>
              ) : capsule ? <CapsuleCover message={m} lang={lang}/> : (
                <div className="chain-message-text family-memory-text" dir="auto">{m.text}</div>
              )}
              {!capsule && <MessageMedia message={m} lang={lang} album />}
              <div className="family-memory-actions">
                {m.canEdit && editingMessageId !== m.id && <button type="button" className="btn-sec" onClick={() => startEditMessage(m)}><Edit2 size={15} aria-hidden="true" /> {t('editMessage',lang)}</button>}
                <button type="button" className="btn-sec family-memory-read" aria-label={capsule?t(capsule.sealed?'capsulePreview':'capsuleOpen',lang)+' · '+t('read',lang):undefined} onClick={() => setImmersiveMsg(m)}>{capsule?.sealed?<LockKeyhole size={16} aria-hidden="true"/>:<FileText size={16} aria-hidden="true"/>} {t(capsule?(capsule.sealed?'capsulePreview':'capsuleOpen'):'read',lang)}</button>
                {!sealed && <button type="button" className="btn-sec" onClick={() => replyTo(m)}>{t('reply',lang)}</button>}
              </div>
            </article>
          </div>
        );})}
      </section>

      {session && msgs.length >= 200 && !older?.done && (
        <button type="button" className="btn-sec" disabled={loadingOlder || !familyVerified} onClick={() => void loadOlder()}>
          {loadingOlder ? t('loading', lang) : fr ? 'Afficher les souvenirs plus anciens' : 'Load older memories'}
        </button>
      )}

      {/* Seal Form */}
      {mediaFailed && <div role="alert" className="glass-card">
        <p>{fr ? 'Pièce jointe non enregistrée. Restez sur cet écran et libérez de l’espace.' : 'Attachment not saved. Stay on this screen and free up storage.'}</p>
        <button type="button" className="btn-primary" disabled={savingMedia} onClick={() => void retryMedia()}>
          {fr ? 'Réessayer la sauvegarde' : 'Retry attachment'}
        </button>
        <button type="button" className="btn-sec" disabled={savingMedia} onClick={discardMedia}>
          {fr ? 'Abandonner cette pièce jointe' : 'Discard unsaved attachment'}
        </button>
      </div>}
      <fieldset id="family-compose" className="glass-card family-compose-editor" data-capsule={msgType === 'capsule'} disabled={pending || saving || savingMedia || startingCapture || mediaFailed} style={{ margin: '1rem 0 0', minWidth: 0 }}>
        <div className="family-compose-heading"><h3>{t(msgType==='capsule'?'capsuleCreate':'sealMsg',lang)}</h3><span><LockKeyhole size={15} aria-hidden="true"/>{t(session?'familyVoice':'guestMode',lang)}</span></div>

        <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>{t('msgType', lang)}</label>
          <select aria-label={t('msgType',lang)} className="form-select" value={msgType} onChange={e => edit({ msgType: e.target.value })}>
            <option value="standard">{t('standard', lang)}</option>
            <option value="birth">{t('birth', lang)}</option>
            <option value="capsule">{t('capsule', lang)}</option>
          </select>
        </div>

        {msgType === 'birth' && (
          <div>
            <div style={{ marginBottom: '0.85rem' }}>
              <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>{t('babyName', lang)}</label>
              <input aria-label={t('babyName',lang)} type="text" className="form-input" value={babyName} onChange={e => edit({ babyName: e.target.value })} placeholder="Lucas..." />
            </div>
            <div style={{ marginBottom: '0.85rem' }}>
              <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>{t('babyDob', lang)}</label>
              <input aria-label={t('babyDob',lang)} type="date" className="form-input" value={babyDob} onChange={e => edit({ babyDob: e.target.value })} />
            </div>
          </div>
        )}

        {msgType === 'capsule' && (
          <div className="capsule-composer">
            <CapsuleCover message={{type:'capsule',lock:validCapsuleYear?Number(unlockYr):null}} lang={lang} draft/>
            <div style={{ marginBottom: '0.85rem' }}>
              <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>{t('capName', lang)} ({t('optional',lang)})</label>
              <input aria-label={t('capName',lang)} type="text" className="form-input" value={capName} maxLength={charMax-1} onChange={e => edit({ capName: e.target.value })} />
            </div>
            <div className="capsule-required-year">
              <label>{t('unlockYr',lang)}</label>
              <UnlockYearPicker lang={lang} value={unlockYr} required onChange={unlockYr=>{edit({unlockYr,capDate:''});setModWarn('');}}/>
              {capDate && <p>{t('capsuleChooseYear',lang)} · {capDate}</p>}
            </div>
          </div>
        )}

        <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>{t('yourMsg', lang)}</label>
          {(fr || lang==='en') && !msgText && <details style={{marginBottom:'.6rem'}}>
            <summary style={{cursor:'pointer',padding:'.65rem 0'}}>{fr ? 'Besoin d’une première phrase ?' : 'Need a first line?'}</summary>
            {(fr ? ['Le jour de tes 18 ans, je voudrais que tu saches…','Une chose que mamie faisait toujours…','Dans dix ans, j’espère que nous…']
              : ['On your 18th birthday, I want you to know…','One thing Grandma always did…','Ten years from now, I hope we…']).map(line =>
              <button className="btn-sec" type="button" key={line} style={{display:'block',whiteSpace:'normal',textAlign:'start',marginBlock:'.4rem',minHeight:44}}
                onClick={() => {
                  const field = messageField.current;
                  if (msgText || !(field instanceof HTMLTextAreaElement) || field.value) return;
                  edit({msgText:line+' '});
                  field.focus();
                }}>{line}</button>)}
          </details>}
          <textarea ref={messageField} aria-label={t('yourMsg',lang)} className="form-textarea" value={msgText} onChange={e => edit({ msgText: e.target.value })} maxLength={charMax} rows={4} />
          <div style={{ textAlign: 'right', fontSize: '.78rem', color: capsuleChars>charMax?'var(--danger)':'var(--text-muted)', marginTop: '0.2rem' }}>
            {capsuleChars}/{charMax}
          </div>
        </div>

        {msgType === 'capsule' && <button type="button" className="capsule-media-toggle" aria-expanded={showMedia} aria-controls="capsule-media-options" onClick={()=>setMediaExpanded(v=>!v)} disabled={Boolean(draft.photo || draft.audio || draft.video || isRecording || isVideoRecording || startingCapture)}>
          <span><Image size={16} aria-hidden="true"/><Mic size={16} aria-hidden="true"/><Video size={16} aria-hidden="true"/>{t('capsuleMedia',lang)}</span><ChevronDown size={17} aria-hidden="true"/>
        </button>}
        <div id="capsule-media-options" hidden={!showMedia}>
        {/* Photo Upload */}
        <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>
            {t('photo', lang)} {!premium && <span style={{ color: '#FFB347', fontSize: '.78rem' }}>✦ PREMIUM</span>}
          </label>
          <div
            onClick={() => {
              if (pending || savingMedia || saving || startingCapture || isRecording || isVideoRecording) return;
              if (premium) photoInputRef.current?.click();
              else setUpgradeOpen(true);
            }}
            style={{ border: '1px dashed rgba(0,255,209,0.22)', borderRadius: 10, padding: '1rem', textAlign: 'center', cursor: 'pointer' }}
          >
            <input ref={photoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handlePhoto} />
            {photoData ? (
              <img src={photoData} alt="" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover', border: '2px solid #00FFD1', margin: '0.5rem auto 0', display: 'block' }} />
            ) : (
              <div style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>📸 {t('tapPhoto', lang)}</div>
            )}
          </div>
          {draft.photo && <button type="button" className="btn-sec" onClick={() => saveMedia('photo', null)}>
            {fr ? 'Supprimer la photo' : 'Remove photo'}
          </button>}
        </div>

        {/* Audio Recorder */}
        <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>
            {t('audio', lang)} {!premium && <span style={{ color: '#FFB347', fontSize: '.78rem' }}>✦ PREMIUM · 3 MIN</span>}
          </label>
          <p style={{ margin: '0 0 .55rem', color: 'var(--text-muted)', fontSize: '.78rem', lineHeight: 1.6 }}>{t('voiceLegacyPhrase', lang)}</p>
          <div style={{ background: 'rgba(0,255,209,0.04)', border: '1px solid rgba(0,255,209,0.2)', borderRadius: 12, padding: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <button
                type="button"
                aria-label={isRecording ? t('recording', lang) : t('tapRecord', lang)}
                disabled={isVideoRecording}
                onClick={toggleRecording}
                style={{
                  width: 46, height: 46, borderRadius: '50%', border: `2px solid ${isRecording ? '#FF2D55' : '#00FFD1'}`,
                  background: 'transparent', color: isRecording ? '#FF2D55' : '#00FFD1', fontSize: '1.1rem',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  animation: isRecording ? 'pulse-rec 1s infinite' : 'none',
                }}
              >
                {isRecording ? '⏹' : '🎙'}
              </button>
              <div style={{ height: 36, background: 'rgba(0,255,209,0.05)', borderRadius: 6, overflow: 'hidden', flex: 1 }}>
                <canvas ref={waveCanvasRef} style={{ width: '100%', height: '100%' }} />
              </div>
              <span style={{ fontSize: '.78rem', color: isRecording ? '#FF2D55' : '#00FFD1', letterSpacing: '0.1em', flexShrink: 0 }}>
                {Math.floor(recSeconds / 60)}:{(recSeconds % 60).toString().padStart(2, '0')}
              </span>
            </div>
            {draft.audio && !isRecording ? (
              <div style={{ display: 'grid', gap: '.55rem' }}>
                {audioPreviewUrl && <AudioPlayer src={audioPreviewUrl} lang={lang} />}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.45rem' }}>
                  <button type="button" className="btn-sec" onClick={() => void toggleRecording()} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.35rem' }}>
                    <RotateCcw size={13} /> {t('recordAgain', lang)}
                  </button>
                  <button type="button" className="btn-sec" onClick={deleteRecording} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.35rem', color: '#FF6B6B', borderColor: 'rgba(255,107,107,.25)' }}>
                    <Trash2 size={13} /> {t('deleteRecording', lang)}
                  </button>
                </div>
                <div style={{ fontSize: '.78rem', color: '#00FFD1', textAlign: 'center' }}>{t('audioReadyReview', lang)}</div>
              </div>
            ) : (
              <div style={{ fontSize: '.78rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                {isRecording ? t('recording', lang) : <><Mic size={12} style={{ display: 'inline', marginRight: 5 }} />{t('tapRecord', lang)}</>}
              </div>
            )}
          </div>
        </div>

        <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>
            {t('video', lang)} {!premium && <span style={{ color: '#FFB347', fontSize: '.78rem' }}>✦ PREMIUM · 60 SEC</span>}
          </label>
          <p style={{ margin: '0 0 .55rem', color: 'var(--text-muted)', fontSize: '.78rem', lineHeight: 1.6 }}>{t('videoLegacyPhrase', lang)}</p>
          <div style={{ background: 'rgba(255,179,71,0.04)', border: '1px solid rgba(255,179,71,0.18)', borderRadius: 12, padding: '1rem' }}>
            {isVideoRecording ? (
              <video ref={liveVideoRef} muted playsInline autoPlay style={{ width: '100%', maxHeight: 220, borderRadius: 10, background: '#020207', objectFit: 'cover', marginBottom: '.65rem' }} />
            ) : videoPreviewUrl ? (
              <video src={videoPreviewUrl} controls playsInline style={{ width: '100%', maxHeight: 220, borderRadius: 10, background: '#020207', objectFit: 'cover', marginBottom: '.65rem' }} />
            ) : (
              <div style={{ border: '1px dashed rgba(255,179,71,.2)', borderRadius: 10, minHeight: 140, display: 'grid', placeItems: 'center', marginBottom: '.65rem', color: 'var(--text-muted)', fontSize: '.78rem', textAlign: 'center', padding: '1rem' }}>
                <div><Camera size={18} style={{ display: 'block', margin: '0 auto .45rem' }} />{t('tapVideo', lang)}</div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: videoPreviewUrl ? '.55rem' : 0 }}>
              <button
                type="button"
                aria-label={isVideoRecording ? t('recording', lang) : t('tapVideo', lang)}
                disabled={isRecording}
                onClick={() => void toggleVideoRecording()}
                style={{
                  width: 46, height: 46, borderRadius: '50%', border: `2px solid ${isVideoRecording ? '#FF6B6B' : '#FFB347'}`,
                  background: 'transparent', color: isVideoRecording ? '#FF6B6B' : '#FFB347', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                }}
              >
                {isVideoRecording ? '⏹' : <Video size={18} />}
              </button>
              <div style={{ flex: 1, color: isVideoRecording ? '#FFB347' : 'rgba(239,246,255,.42)', fontSize: '.78rem', lineHeight: 1.55 }}>
                {isVideoRecording ? t('recording', lang) : t('recordVideo', lang)}
              </div>
              <span style={{ fontSize: '.78rem', color: isVideoRecording ? '#FFB347' : 'rgba(239,246,255,.55)', letterSpacing: '0.1em', flexShrink: 0 }}>
                {Math.floor(videoSeconds / 60)}:{(videoSeconds % 60).toString().padStart(2, '0')}
              </span>
            </div>
            {draft.video && !isVideoRecording && (
              <div style={{ display: 'grid', gap: '.55rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.45rem' }}>
                  <button type="button" className="btn-sec" onClick={() => void toggleVideoRecording()} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.35rem' }}>
                    <RotateCcw size={13} /> {t('recordAgain', lang)}
                  </button>
                  <button type="button" className="btn-sec" onClick={deleteVideoRecording} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '.35rem', color: '#FF6B6B', borderColor: 'rgba(255,107,107,.25)' }}>
                    <Trash2 size={13} /> {t('deleteRecording', lang)}
                  </button>
                </div>
                <div style={{ fontSize: '.78rem', color: '#FFB347', textAlign: 'center' }}>{t('videoReadyReview', lang)}</div>
              </div>
            )}
          </div>
        </div>

        </div>
        {/* Emotion */}
        <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>{t('emotion', lang)}</label>
          <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
            {EMOJIS.map(e => (
              <button key={e} className={`emo-btn sel-${e === emo ? e : ''}`} onClick={() => edit({ emo: e })}>
                {t(`e${e.charAt(0).toUpperCase() + e.slice(1)}`, lang)}
              </button>
            ))}
          </div>
        </div>

        {/* Optional time lock for other messages */}
        {msgType !== 'capsule' && <div style={{ marginBottom: '0.85rem' }}>
          <label style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-muted)', letterSpacing: '0.12em', marginBottom: '0.32rem' }}>
            {t('unlockYr', lang)} <span style={{ opacity: 0.7 }}>({t('optional', lang)})</span>
          </label>
          <UnlockYearPicker lang={lang} value={unlockYr} onChange={unlockYr => edit({ unlockYr, capDate })} />
        </div>}

        {modWarn && (
          <div style={{ background: 'rgba(255,45,85,0.07)', border: '1px solid rgba(255,45,85,0.28)', color: '#FF2D55', fontSize: '.78rem', padding: '0.85rem', borderRadius: 8, marginTop: '0.65rem', lineHeight: 1.65, textAlign: 'center' }}>
            {modWarn}
          </div>
        )}

        {session && !pending && (
          <p role="status" style={{ fontSize: '.78rem', margin: '.75rem 0', color: failed || mediaFailed || unavailable ? '#FFB347' : '#00FFD1' }}>
            {failed || mediaFailed ? storageWarning : !activeFamilyId ? t('familyCloudError', lang)
              : missing ? (fr ? 'Pièce jointe illisible. Remplacez-la ou supprimez-la.' : 'Unreadable attachment. Replace or remove it.')
              : savingMedia ? (fr ? 'Traitement des pièces jointes…' : 'Processing attachments…')
              : local ? (fr ? 'Brouillon chiffré sur cet appareil' : 'Encrypted draft on this device') : ''}
          </p>
        )}
        {!pending && <button className="btn-primary" onClick={() => void handleSubmit()} disabled={unavailable || saving || isRecording || isVideoRecording}>
          {saving ? t('savingCloud', lang) : offline ? (fr ? 'Envoyer au retour du réseau' : 'Send when back online') : t('sealBtn', lang)}
        </button>}
      </fieldset>
      {pending && (
        <div role="status" style={{ fontSize: '.8rem', margin: '.75rem 0', color: '#FFB347' }}>
          {status === 'retry' ? (fr ? 'Échec temporaire. Nouvel essai dans 15 s.' : 'Temporary failure. Retrying in 15 s.')
            : status === 'sending' ? t('savingCloud', lang)
            : status ? (fr ? 'Transfert des pièces jointes ' : 'Uploading attachments ') + status
            : fr ? 'Envoi en attente de connexion et de vérification de la famille.' : 'Waiting for a connection and family verification.'}
          {!started && <button className="btn-sec" onClick={() => { if (!cancel()) showNotif(storageWarning, '#FFB347'); }}>
            {fr ? 'Annuler l’envoi et garder le brouillon' : 'Cancel sending and keep draft'}
          </button>}
        </div>
      )}

      {!premium && (
        <button className="btn-amber" onClick={() => setUpgradeOpen(true)}>{t('premiumBtn', lang)}</button>
      )}
    </div>
  );
}
