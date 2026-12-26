import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { BookOpen, LockKeyhole, MailOpen, Volume2, VolumeX, X } from 'lucide-react';
import { capsulePresentation } from '@/lib/capsulePresentation';
import './capsule-reader-v2.css';

export default function ImmersiveReader() {
  const { immersiveMsg, setImmersiveMsg, lang } = useStore();
  const readerRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [soundOn, setSoundOn] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if(audioCtxRef.current) void audioCtxRef.current.close().catch(() => {}); }, []);

  useEffect(() => {
    const node = readerRef.current;
    if (!immersiveMsg || !node) return;
    node.showModal();
    return () => node.close();
  }, [immersiveMsg]);

  useEffect(() => {
    if (!immersiveMsg) {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (audioCtxRef.current) void audioCtxRef.current.suspend().catch(() => {});
      setSoundOn(false);
      return;
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const pts: { x: number; y: number; vx: number; vy: number; r: number; a: number }[] = [];
    for (let i = 0; i < 45; i++) {
      pts.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: (Math.random() - 0.5) * 0.22,
        r: Math.random() * 1.6 + 0.3,
        a: Math.random() * 0.2 + 0.04,
      });
    }

    let animId: number;
    function draw() {
      if (!immersiveMsg) return;
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
      pts.forEach(p => {
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(0,255,209,${p.a})`;
        ctx!.fill();
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > canvas!.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas!.height) p.vy *= -1;
      });
      animId = requestAnimationFrame(draw);
    }
    animId = requestAnimationFrame(draw);

    return () => cancelAnimationFrame(animId);
  }, [immersiveMsg]);



  useEffect(() => {
    if (!soundOn || !immersiveMsg) return;

    try {
      if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
      const ctx = audioCtxRef.current;
      void ctx.resume().catch(() => {});

      const notes = [261.6, 293.7, 329.6, 349.2, 392];
      let ni = 0;

      intervalRef.current = setInterval(() => {
        if (!soundOn) return;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.connect(g);
        g.connect(ctx.destination);
        o.frequency.value = notes[ni % notes.length];
        g.gain.setValueAtTime(0.02, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0, ctx.currentTime + 2);
        o.start();
        o.stop(ctx.currentTime + 2);
        ni++;
      }, 2200);
    } catch (e) {
      console.error('Audio error:', e);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (audioCtxRef.current) void audioCtxRef.current.suspend().catch(() => {});
    };
  }, [soundOn, immersiveMsg]);

  const toggleSound = () => {
    setSoundOn(prev => !prev);
  };

  if (!immersiveMsg) return null;
  const capsule=capsulePresentation(immersiveMsg,lang);

  return (
    <dialog ref={readerRef} className="immersive-reader" aria-labelledby="reader-author"
      onCancel={event => { event.preventDefault(); setImmersiveMsg(null); }}>
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="reader-toolbar">
        <button type="button" aria-label={t('close',lang)} onClick={() => setImmersiveMsg(null)}><X size={22} aria-hidden="true"/>{t('close',lang)}</button>
        <button type="button" aria-pressed={soundOn} onClick={toggleSound}>{soundOn ? <Volume2 size={20} aria-hidden="true"/> : <VolumeX size={20} aria-hidden="true"/>}{t('sound',lang)}{soundOn ? ' · '+t('soundOn',lang) : ''}</button>
      </div>
      <article className={'reader-leaf'+(capsule?' capsule-reader-leaf '+(capsule.sealed?'is-sealed':'is-open'):'')}>
        {capsule ? <div className="capsule-reader-status">{capsule.sealed?<LockKeyhole size={26} aria-hidden="true"/>:<MailOpen size={28} aria-hidden="true"/>}<span>{t(capsule.sealed?'capsulePreview':'capsuleOpen',lang)}</span><strong>{capsule.date??t('capsuleNoDate',lang)}</strong>{capsule.sealed&&<small>{t('capsuleStillSealed',lang)}</small>}</div> : <BookOpen size={31} strokeWidth={1.4} aria-hidden="true"/>}
        <h2 id="reader-author">{immersiveMsg.a} <span>· {immersiveMsg.y}</span></h2>
        <p>{immersiveMsg.text}</p>
        {immersiveMsg.photo && <img src={immersiveMsg.photo} alt={t('familyPhoto',lang)}/>}
        {immersiveMsg.audioUrl && <audio src={immersiveMsg.audioUrl} controls preload="metadata" aria-label={t('familyVoiceRecording',lang)}/>}
        {immersiveMsg.videoUrl && <video src={immersiveMsg.videoUrl} controls playsInline preload="metadata" aria-label={t('familyMediaGallery',lang)}/>}
      </article>
    </dialog>
  );
}