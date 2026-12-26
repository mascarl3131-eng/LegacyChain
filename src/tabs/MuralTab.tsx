import { draftStorage, flushDrafts } from '../lib/vault';
import { useRef, useState, useEffect, useCallback } from 'react';
import { Download, Redo2, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import MessageMedia from '@/components/MessageMedia';
import MuralCloudPanel from '@/components/MuralCloudPanel';
import '@/components/mural-cloud.css';

type Tool = 'brush' | 'glow' | 'eraser';

const COLORS = ['#00FFD1', '#C084FC', '#FFB347', '#FF6B9D', '#EFF6FF', '#FF2D55'];
const PAPER_COLORS=['#285C53','#294B72','#835926','#99515D','#695A87','#23302C'];
const baseColor=(tone:'heritage'|'paper')=>tone==='paper'?'#FFFCF5':'#04030A';

export default function MuralTab() {
  const { session, activeFamilyId, premium } = useStore();
  // Never reuse a canvas, history or network preview across account/family scopes.
  return <MuralEditor key={JSON.stringify([session?.user.id ?? 'guest',activeFamilyId,premium])}/>;
}

function MuralEditor() {
  const { lang, premium, theme, user, familyName, msgs, setUpgradeOpen, session, activeFamilyId, showNotif } = useStore();
  const muralKey = 'legacychain-mural-' + JSON.stringify([session?.user.id ?? 'guest', activeFamilyId]);
  const recoveryKey = 'legacychain-mural-recovery-' + JSON.stringify([session?.user.id ?? 'guest',activeFamilyId]);
  const [hasRecovery,setHasRecovery]=useState(()=>!!draftStorage.getItem(recoveryKey));
  const familyMedia = msgs.filter(message => message.photo || message.audioUrl || message.videoUrl);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<Tool>('brush');
  const [canvasTone,setCanvasTone]=useState<'heritage'|'paper'>(theme);
  const [color, setColor] = useState(theme==='paper'?PAPER_COLORS[0]:COLORS[0]);
  const palette=canvasTone==='paper'?PAPER_COLORS:COLORS;
  const isDrawing = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);
  const [historyState, setHistoryState] = useState({ index: -1, count: 0 });

  const saveSnapshot = useCallback((persist = true) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const snapshot = canvas.toDataURL();
    historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
    historyRef.current.push(snapshot);
    if (historyRef.current.length > 20) historyRef.current.shift();
    historyIndexRef.current = historyRef.current.length - 1;
    try { if (persist) draftStorage.setItem(muralKey, snapshot); }
    catch { showNotif(lang === 'fr' ? 'Fresque non enregistrée sur cet appareil' : 'Could not save mural locally', '#FFBB66'); }
    setHistoryState({ index: historyIndexRef.current, count: historyRef.current.length });
  }, [muralKey, lang, showNotif]);

  useEffect(() => {
    if (!premium) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      if (!canvas.dataset.init) {
        canvas.width = parent.offsetWidth;
        canvas.height = Math.max(260, Math.round(canvas.getBoundingClientRect().height));
        ctx.fillStyle = baseColor(theme);
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if(theme==='heritage') for (let i = 0; i < 80; i++) {
          ctx.beginPath();
          ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 0.8 + 0.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(239,246,255,${Math.random() * 0.3 + 0.05})`;
          ctx.fill();
        }
        canvas.dataset.init = '1';
        const stored = draftStorage.getItem(muralKey);
        if (stored) {
          const image = new Image();
          image.onload = () => { if(!canvas.isConnected)return; canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.style.height='auto';ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            const pixel=ctx.getImageData(0,0,1,1).data;const tone=pixel[0]+pixel[1]+pixel[2]>450?'paper':'heritage';setCanvasTone(tone);setColor(current=>(tone==='paper'?PAPER_COLORS:COLORS).includes(current)?current:(tone==='paper'?PAPER_COLORS[0]:COLORS[0]));saveSnapshot(false); };
          image.src = stored;
        } else {
          saveSnapshot(false);
        }
      }
    };
    resize();

    const getPos = (e: MouseEvent | TouchEvent) => {
      const r = canvas.getBoundingClientRect();
      const cx = 'touches' in e ? e.touches[0]?.clientX ?? e.changedTouches[0].clientX : e.clientX;
      const cy = 'touches' in e ? e.touches[0]?.clientY ?? e.changedTouches[0].clientY : e.clientY;
      return { x: (cx - r.left) * canvas.width / Math.max(r.width,1), y: (cy - r.top) * canvas.height / Math.max(r.height,1) };
    };

    const start = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      isDrawing.current = true;
      const p = getPos(e);
      lastPos.current = p;
    };
    const move = (e: MouseEvent | TouchEvent) => {
      e.preventDefault();
      if (!isDrawing.current) return;
      const p = getPos(e);
      const { x, y } = lastPos.current;

      if (tool === 'brush') {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
      } else if (tool === 'eraser') {
        ctx.clearRect(p.x - 10, p.y - 10, 20, 20);
      } else if (tool === 'glow') {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 18);
        const hex = color.replace('#', '');
        const rr = parseInt(hex.slice(0, 2), 16), gg = parseInt(hex.slice(2, 4), 16), bb = parseInt(hex.slice(4, 6), 16);
        g.addColorStop(0, `rgba(${rr},${gg},${bb},.35)`); g.addColorStop(1, 'transparent');
        ctx.fillStyle = g; ctx.fillRect(p.x - 18, p.y - 18, 36, 36);
      }
      lastPos.current = p;
    };
    const end = () => {
      if (isDrawing.current) saveSnapshot();
      isDrawing.current = false;
    };

    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
    canvas.addEventListener('mouseleave', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);

    return () => {
      canvas.removeEventListener('mousedown', start);
      canvas.removeEventListener('mousemove', move);
      canvas.removeEventListener('mouseup', end);
      canvas.removeEventListener('mouseleave', end);
      canvas.removeEventListener('touchstart', start);
      canvas.removeEventListener('touchmove', move);
      canvas.removeEventListener('touchend', end);
      canvas.removeEventListener('touchcancel', end);
    };
  }, [premium, tool, color, muralKey, saveSnapshot, theme]);

  const restoreSnapshot = (index: number) => {
    const canvas = canvasRef.current;
    const snapshot = historyRef.current[index];
    if (!canvas || !snapshot) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const image = new Image();
    image.onload = () => {
      if(!canvas.isConnected)return;
      canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.style.height='auto';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixel=ctx.getImageData(0,0,1,1).data;const tone=pixel[0]+pixel[1]+pixel[2]>450?'paper':'heritage';setCanvasTone(tone);setColor(current=>(tone==='paper'?PAPER_COLORS:COLORS).includes(current)?current:(tone==='paper'?PAPER_COLORS[0]:COLORS[0]));
      try { draftStorage.setItem(muralKey, snapshot); }
      catch { showNotif(lang === 'fr' ? 'Fresque non enregistrée sur cet appareil' : 'Could not save mural locally', '#FFBB66'); }
      historyIndexRef.current = index;
      setHistoryState({ index, count: historyRef.current.length });
    };
    image.src = snapshot;
  };

  const currentSnapshot=()=>canvasRef.current?.toDataURL('image/png')??null;
  // Explicit import is never an automatic replacement. Preserve the previous
  // local canvas durably before changing it and keep it available after reload.
  const importImage=async(png:string)=>{
    const canvas=canvasRef.current;
    if(!canvas||!png.startsWith('data:image/png;base64,iVBORw0KGgo'))return false;
    const previous=canvas.toDataURL('image/png');
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('PNG'));image.src=png;});
    if(!canvas.isConnected||canvasRef.current!==canvas||canvas.toDataURL('image/png')!==previous||isDrawing.current
      ||!image.naturalWidth||!image.naturalHeight||image.naturalWidth>2200||image.naturalHeight>1800||
      image.naturalWidth*image.naturalHeight>3000000)return false;
    // Keep the most recent pre-import drawing in a durable recovery slot.
    draftStorage.setItem(recoveryKey,previous);
    await flushDrafts(recoveryKey);
    if(!canvas.isConnected||canvasRef.current!==canvas||canvas.toDataURL('image/png')!==previous||isDrawing.current)return false;
    const ctx=canvas.getContext('2d');
    if(!ctx)return false;
    canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.style.height='auto';
    ctx.drawImage(image,0,0);
    const pixel=ctx.getImageData(0,0,1,1).data;
    const tone=pixel[0]+pixel[1]+pixel[2]>450?'paper':'heritage';
    setCanvasTone(tone);setColor(tone==='paper'?PAPER_COLORS[0]:COLORS[0]);
    saveSnapshot();
    setHasRecovery(true);
    await flushDrafts(muralKey);
    return true;
  };
  const restoreLocal=async()=>{
    const previous=draftStorage.getItem(recoveryKey);
    return previous?importImage(previous):false;
  };
  const addText = () => {
    if (!premium) return;
    const txt = prompt(t('addTextPrompt', lang));
    if (!txt) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.font = "bold 18px 'Cinzel',serif";
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(txt, canvas.width / 2, canvas.height / 2);
    saveSnapshot();
  };

  const addYear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.font = "bold 13px 'DM Mono',monospace";
    ctx.fillStyle = canvasTone==='paper'?'rgba(40,92,83,.75)':'rgba(0,255,209,0.35)';
    ctx.fillText(new Date().getFullYear().toString(), Math.random() * (canvas.width - 60) + 30, Math.random() * (canvas.height - 30) + 20);
    saveSnapshot();
  };

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.download = `legacychain-mural-${familyName}.png`;
    a.href = canvas.toDataURL();
    a.click();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = baseColor(theme);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setCanvasTone(theme);setColor(theme==='paper'?PAPER_COLORS[0]:COLORS[0]);
    saveSnapshot();
  };

  if (!premium) {
    return (
      <div>
        <h2 className="font-display interior-title">{t('navMural', lang)}</h2>
        <p className="mural-local-note">{t('muralAutosave',lang)}</p>
        <div className="glass-card" style={{ textAlign: 'center' }}>
          <p style={{ fontSize: '.83rem', color: 'rgba(255,179,71,0.7)', marginBottom: '0.75rem', lineHeight: 1.65 }}>🎨 {t('muralPremiumDesc', lang)}</p>
          <button className="btn-amber" style={{ marginTop: 0 }} onClick={() => setUpgradeOpen(true)}>✦ {t('unlockBtn', lang)}</button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2 className="font-display interior-title">{t('navMural', lang)}</h2>
      <p className="mural-local-note">{t('muralAutosave',lang)}</p>

      <div className="mural-toolbar">
        <button className="btn-sec" disabled={historyState.index <= 0} onClick={() => restoreSnapshot(historyIndexRef.current - 1)} aria-label="Undo"><Undo2 size={14} /></button>
        <button className="btn-sec" disabled={historyState.index >= historyState.count - 1} onClick={() => restoreSnapshot(historyIndexRef.current + 1)} aria-label="Redo"><Redo2 size={14} /></button>
        {(['brush', 'glow', 'eraser'] as Tool[]).map(tl => (
          <button key={tl} aria-pressed={tool === tl} className="btn-sec" style={{ fontSize: '.83rem', borderColor: tool === tl ? '#00FFD1' : undefined, color: tool === tl ? '#00FFD1' : undefined }} onClick={() => setTool(tl)}>
            {tl === 'brush' ? `✏️ ${t('brush', lang)}` : tl === 'glow' ? `✨ ${t('glow', lang)}` : `⬜ ${t('erase', lang)}`}
          </button>
        ))}
        <button className="btn-sec" style={{ fontSize: '.83rem' }} onClick={addText}>T {t('textTool', lang)}</button>
        <button className="btn-sec" style={{ fontSize: '.83rem' }} onClick={addYear}>📅 {t('yearTool', lang)}</button>
        <div className="mural-palette">
          {palette.map(c => (
            <button type="button" key={c} aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} className="mural-swatch"><span style={{'--mural-swatch':c} as React.CSSProperties}/></button>
          ))}
        </div>
      </div>

      <div className="mural-canvas-frame" data-canvas-tone={canvasTone}>
        <canvas ref={canvasRef} className="mural-canvas" aria-label={t('navMural',lang)} />
      </div>

      <div className="mural-actions">
        <button className="btn-sec" style={{ flex: 1, fontSize: '.83rem', display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: '.3rem' }} onClick={() => saveSnapshot()}><Save size={13} /> {t('saveMural', lang)}</button>
        <button className="btn-sec" style={{ flex: 1, fontSize: '.83rem', display: 'inline-flex', justifyContent: 'center', alignItems: 'center', gap: '.3rem' }} onClick={exportPng}><Download size={13} /> {t('exportPng', lang)}</button>
        <button className="btn-sec" style={{ fontSize: '.83rem' }} onClick={clearCanvas} aria-label={t('clear', lang)}><Trash2 size={13} /></button>
      </div>
      <div style={{ fontSize: '.83rem', color: 'var(--text-muted)', textAlign: 'center', marginTop: '0.5rem' }}>
        <RotateCcw size={10} style={{ display: 'inline', marginRight: 4 }} /> {t('muralAutosave', lang)} · {t('signed', lang)} : {user?.first} · {new Date().getFullYear()}
      </div>

      <MuralCloudPanel snapshot={currentSnapshot} importImage={importImage} restoreLocal={restoreLocal} hasRecovery={hasRecovery}/>

      <section className="glass-card" style={{ marginTop: '1rem' }}>
        <div style={{ color: '#00FFD1', fontSize: '.83rem', letterSpacing: '.12em', marginBottom: '.3rem' }}>{t('familyMediaGallery', lang)}</div>
        <p style={{ color: 'var(--text-muted)', fontSize: '.83rem', lineHeight: 1.6, margin: '0 0 .8rem' }}>{t('familyMediaGalleryDesc', lang)}</p>
        {familyMedia.length ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '.65rem' }}>
            {familyMedia.map(message => (
              <article key={message.id} style={{ padding: '.65rem', borderRadius: 10, background: 'rgba(0,255,209,.025)', border: '1px solid rgba(0,255,209,.12)' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: '.83rem' }}>{message.a} · {message.y}</div>
                <MessageMedia message={message} lang={lang} />
              </article>
            ))}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-muted)', fontSize: '.83rem', border: '1px dashed rgba(0,255,209,.14)', borderRadius: 9 }}>{t('noFamilyMedia', lang)}</div>
        )}
      </section>
    </div>
  );
}
