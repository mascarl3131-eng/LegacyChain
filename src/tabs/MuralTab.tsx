import { draftStorage, flushDrafts } from '../lib/vault';
import { useRef, useState, useEffect, useCallback } from 'react';
import { Brush, CalendarDays, Check, Download, Eraser, Images, LockKeyhole, Maximize2, Minimize2, Palette, Redo2, Save, Sparkles, Trash2, Type, Undo2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import FamilyArtworkGallery from '@/components/FamilyArtworkGallery';
import MuralCloudPanel from '@/components/MuralCloudPanel';
import '@/components/mural-cloud.css';
import './mural-studio.css';

type Tool = 'brush' | 'glow' | 'eraser' | 'text' | 'year';
const TOOLS=[['brush',Brush,'brush'],['glow',Sparkles,'glow'],['eraser',Eraser,'erase'],['text',Type,'textTool'],['year',CalendarDays,'yearTool']] as const;

const COLORS = ['#EFF6FF','#FFB347','#00FFD1','#C084FC','#FF6B9D','#FF2D55','#5AA897','#81A5D6'];
const PAPER_COLORS=['#23302C','#285C53','#294B72','#835926','#99515D','#695A87','#B49061','#AF6651'];
const baseColor=(tone:'heritage'|'paper')=>tone==='paper'?'#FFFCF5':'#04030A';

export default function MuralTab() {
  const { session, activeFamilyId, premium } = useStore();
  // Never reuse a canvas, history or network preview across account/family scopes.
  return <MuralEditor key={JSON.stringify([session?.user.id ?? 'guest',activeFamilyId,premium])}/>;
}

function MuralEditor() {
  const { lang, premium, theme, familyName, setUpgradeOpen, session, activeFamilyId, showNotif } = useStore();
  const muralKey = 'legacychain-mural-' + JSON.stringify([session?.user.id ?? 'guest', activeFamilyId]);
  const recoveryKey = 'legacychain-mural-recovery-' + JSON.stringify([session?.user.id ?? 'guest',activeFamilyId]);
  const [hasRecovery,setHasRecovery]=useState(()=>!!draftStorage.getItem(recoveryKey));
  const [section,setSection]=useState<'studio'|'gallery'>(premium?'studio':'gallery');
  const [expanded,setExpanded]=useState(false);
  const [brushSize,setBrushSize]=useState(12);
  const [opacity,setOpacity]=useState(100);
  const [text,setText]=useState('');
  const expandRef=useRef<HTMLButtonElement>(null);
  const studioRef=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=studioRef.current;if(!dialog)return;
    if(expanded){if(dialog.open)dialog.close();dialog.showModal();expandRef.current?.focus();}
    else if(dialog.matches(':modal')){dialog.close();dialog.show();expandRef.current?.focus();}
  },[expanded,premium]);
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
    if(historyRef.current[historyIndexRef.current]===snapshot){
      if(persist)try{draftStorage.setItem(muralKey,snapshot);}catch{showNotif(lang==='fr'?'Fresque non enregistrée sur cet appareil':'Could not save mural locally','#FFBB66');}
      return;
    }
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
        canvas.width = 1440;
        canvas.height = 960;
        ctx.fillStyle = baseColor(theme);
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        canvas.dataset.init = '1';
        const stored = draftStorage.getItem(muralKey);
        if (stored) {
          const image = new Image();
          image.onload = () => { if(!canvas.isConnected)return; canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.style.height='auto';ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            const pixel=ctx.getImageData(0,0,1,1).data;const tone=pixel[0]+pixel[1]+pixel[2]>450?'paper':'heritage';setCanvasTone(tone);setColor(current=>(tone==='paper'?PAPER_COLORS:COLORS).includes(current)?current:(tone==='paper'?PAPER_COLORS[0]:COLORS[0]));saveSnapshot(false);canvas.dataset.ready='1'; };
          image.onerror=()=>{if(canvas.isConnected){canvas.dataset.ready='1';saveSnapshot(false);}};
          image.src = stored;
        } else {
          saveSnapshot(false);
          canvas.dataset.ready='1';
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

    const stroke=(from:{x:number;y:number},to:{x:number;y:number})=>{
      ctx.save();
      ctx.lineCap='round';ctx.lineJoin='round';
      const size=brushSize*(tool==='eraser'?1.9:1);
      if(tool==='glow'){
        const radius=Math.max(5,size*1.55),distance=Math.hypot(to.x-from.x,to.y-from.y);
        const steps=Math.max(1,Math.ceil(distance/Math.max(radius*.45,1)));
        ctx.globalAlpha=opacity/100;
        for(let i=0;i<=steps;i++){
          const x=from.x+(to.x-from.x)*i/steps,y=from.y+(to.y-from.y)*i/steps;
          const g=ctx.createRadialGradient(x,y,0,x,y,radius);
          g.addColorStop(0,color+'9e');g.addColorStop(1,color+'00');
          ctx.fillStyle=g;ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
        }
      }else{
        ctx.strokeStyle=tool==='eraser'?baseColor(canvasTone):color;
        ctx.fillStyle=ctx.strokeStyle;ctx.globalAlpha=tool==='eraser'?1:opacity/100;ctx.lineWidth=size;
        ctx.beginPath();
        if(from.x===to.x&&from.y===to.y){ctx.arc(to.x,to.y,size/2,0,Math.PI*2);ctx.fill();}
        else{ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();}
      }
      ctx.restore();
    };
    const start = (e: MouseEvent | TouchEvent) => {
      if('button' in e&&e.button!==0)return;
      e.preventDefault();if(!canvas.dataset.ready)return;
      const p=getPos(e);
      if(tool==='text'||tool==='year'){
        const value=tool==='year'?String(new Date().getFullYear()):text.trim();
        if(!value)return;
        ctx.save();ctx.font=`600 ${Math.max(20,brushSize*3)}px Georgia,serif`;ctx.fillStyle=color;
        ctx.globalAlpha=opacity/100;ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(value,p.x,p.y,canvas.width*.85);ctx.restore();
        saveSnapshot();if(tool==='text')setText('');return;
      }
      isDrawing.current=true;lastPos.current=p;stroke(p,p);
    };
    const move=(e:MouseEvent|TouchEvent)=>{
      e.preventDefault();if(!isDrawing.current)return;
      const p=getPos(e);stroke(lastPos.current,p);lastPos.current=p;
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
  }, [premium, tool, color, brushSize, opacity, text, canvasTone, muralKey, saveSnapshot, theme]);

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
  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.download = `legacychain-mural-${familyName}.png`;
    a.href = canvas.toDataURL();
    a.click();
  };

  const clearCanvas = () => {
    if (!window.confirm(t('muralClearConfirm',lang)))return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = baseColor(theme);
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setCanvasTone(theme);setColor(theme==='paper'?PAPER_COLORS[0]:COLORS[0]);
    saveSnapshot();
  };

  return <div className="mural-studio-page">
    <nav className="mural-subnav" aria-label={t('navMural',lang)}>
      <button type="button" className="mural-studio-button" aria-pressed={section==='studio'} onClick={()=>setSection('studio')}><Palette size={18}/>{t('muralStudio',lang)}</button>
      <button type="button" className="mural-studio-button" aria-pressed={section==='gallery'} onClick={()=>{setExpanded(false);setSection('gallery');}}><Images size={18}/>{t('muralGallery',lang)}</button>
    </nav>
    {!premium&&section==='studio'&&<section className="gallery-family-only"><Palette size={30}/><h2>{t('muralStudio',lang)}</h2><p>{t('muralPremiumDesc',lang)}</p><button type="button" className="mural-studio-button is-primary" onClick={()=>setUpgradeOpen(true)}><LockKeyhole size={17}/>{t('unlockBtn',lang)}</button></section>}
    {premium&&<dialog open ref={studioRef} aria-label={t('muralStudio',lang)} className={'mural-studio'+(expanded?' mural-expanded':'')} hidden={section!=='studio'} onCancel={event=>{event.preventDefault();setExpanded(false);}}>
      <header className="mural-studio-heading">
        <div><h2 className="font-display">{t('muralStudio',lang)}</h2><span className="mural-autosave"><Check size={15} aria-hidden="true"/>{t('muralAutosave',lang)}</span></div>
        <div className="mural-actions">
          <button className="mural-studio-button" type="button" onClick={()=>saveSnapshot()} aria-label={t('saveMural',lang)} title={t('saveMural',lang)}><Save size={18}/><span>{t('saveMural',lang)}</span></button>
          <button className="mural-studio-button" type="button" onClick={exportPng} aria-label={t('exportPng',lang)} title={t('exportPng',lang)}><Download size={18}/><span>{t('exportPng',lang)}</span></button>
          <button ref={expandRef} className="mural-studio-button" type="button" onClick={()=>setExpanded(v=>!v)} aria-label={t(expanded?'muralCollapse':'muralExpand',lang)} title={t(expanded?'muralCollapse':'muralExpand',lang)}>{expanded?<Minimize2 size={19}/>:<Maximize2 size={19}/>}</button>
        </div>
      </header>
      <div className="mural-workbench">
        <div className="mural-toolbar" aria-label={t('muralTools',lang)}>
          <div className="mural-toolbar-group">
            <span className="mural-group-label">{t('muralTools',lang)} · {t(TOOLS.find(entry=>entry[0]===tool)?.[2]||'brush',lang)}</span>
            <div className="mural-tool-grid">
              {TOOLS.map(([tl,Icon,key])=><button type="button" key={tl} className="mural-studio-button mural-tool" aria-pressed={tool===tl} onClick={()=>setTool(tl)}><Icon size={19} aria-hidden="true"/><span>{t(key,lang)}</span></button>)}
              <button className="mural-studio-button mural-tool mural-clear" type="button" onClick={clearCanvas} aria-label={t('clear',lang)} title={t('clear',lang)}><Trash2 size={18}/><span>{t('clear',lang)}</span></button>
            </div>
          </div>
          <div className="mural-toolbar-group">
            <span className="mural-group-label">{t('muralColors',lang)}</span>
            <div className="mural-palette">{palette.map(c=><button type="button" key={c} aria-label={c} aria-pressed={color===c} onClick={()=>setColor(c)} className="mural-swatch"><span style={{'--mural-swatch':c} as React.CSSProperties}/></button>)}
              <label className="mural-custom-swatch" title={t('muralCustomColor',lang)} style={{'--mural-current':color} as React.CSSProperties}><Palette size={18}/><input type="color" aria-label={t('muralCustomColor',lang)} value={color} onChange={e=>setColor(e.target.value.toUpperCase())}/></label>
            </div>
          </div>
          <div className="mural-toolbar-group mural-sliders">
            <label><span>{t('muralThickness',lang)} <b>{brushSize}</b></span><input type="range" min={2} max={64} step={1} value={brushSize} onChange={e=>setBrushSize(Number(e.target.value))}/></label>
            <label><span>{t('muralOpacity',lang)} <b>{opacity}%</b></span><input type="range" min={10} max={100} step={5} value={opacity} onChange={e=>setOpacity(Number(e.target.value))}/></label>
            <div className="mural-stroke-preview" aria-hidden="true"><i style={{width:Math.min(78,brushSize),height:Math.min(30,brushSize),background:color,opacity:opacity/100}}/></div>
          </div>
          {tool==='text'&&<label className="mural-text-entry">{t('addTextPrompt',lang)}<input type="text" value={text} maxLength={120} onChange={e=>setText(e.target.value)}/><small>{t('muralPlaceText',lang)}</small></label>}
          {tool==='year'&&<small className="mural-place-hint">{t('muralPlaceText',lang)}</small>}
        </div>
        <div className="mural-artboard">
          <div className="mural-artboard-head">
            <span><Palette size={14}/>{t('navMural',lang)}</span>
            <div className="mural-history"><button type="button" className="mural-studio-button" disabled={historyState.index<=0} onClick={()=>restoreSnapshot(historyIndexRef.current-1)} aria-label={t('muralUndo',lang)}><Undo2 size={20}/></button><button type="button" className="mural-studio-button" disabled={historyState.index>=historyState.count-1} onClick={()=>restoreSnapshot(historyIndexRef.current+1)} aria-label={t('muralRedo',lang)}><Redo2 size={20}/></button></div>
          </div>
          <div className="mural-mat"><div className="mural-canvas-frame" data-canvas-tone={canvasTone}><canvas ref={canvasRef} className="mural-canvas" aria-label={t('navMural',lang)}/></div></div>
          <div className="mural-artboard-foot"><LockKeyhole size={15} aria-hidden="true"/><span>{t('muralCloudPrivate',lang)}</span></div>
        </div>
      </div>
    </dialog>}
    {section==='gallery'&&<FamilyArtworkGallery snapshot={currentSnapshot}/>}
    {premium&&<div hidden={section!=='gallery'}><MuralCloudPanel snapshot={currentSnapshot} importImage={importImage} restoreLocal={restoreLocal} hasRecovery={hasRecovery}/></div>}
  </div>;
}
