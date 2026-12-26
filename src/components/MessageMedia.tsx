import { useEffect,useRef,useState,type ReactNode } from 'react';
import { Image, Mic2, Video, X } from 'lucide-react';
import type { Message } from '@/lib/data';
import type { LangCode } from '@/lib/i18n';
import { t } from '@/lib/i18n';
import AudioPlayer from '@/components/AudioPlayer';

function MediaDialog({label,closeLabel,onClose,children}:{label:string;closeLabel:string;onClose:()=>void;children:ReactNode}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    node.showModal();
    return ()=>{if(node.open)node.close();};
  },[]);
  return <dialog ref={dialog} className="media-photo-dialog" aria-label={label} onCancel={event=>{event.preventDefault();onClose();}}
    onClick={event=>{if(event.target===event.currentTarget)onClose();}}
    style={{position:'fixed',inset:0,width:'100%',height:'100%',maxWidth:'none',maxHeight:'none',border:0,margin:0,padding:'1rem',display:'grid',placeItems:'center',background:'rgba(0,0,0,.92)',color:'#fff'}}>
    {children}
    <button type="button" onClick={onClose} aria-label={closeLabel} autoFocus style={{position:'absolute',zIndex:2,top:18,insetInlineEnd:18,width:44,height:44,borderRadius:'50%',border:'1px solid rgba(255,255,255,.5)',background:'#111522',color:'#fff',display:'grid',placeItems:'center',cursor:'pointer'}}><X size={22} aria-hidden="true"/></button>
  </dialog>;
}

export default function MessageMedia({
  message,
  lang,
  compact = false,
  album = false,
}: {
  message: Message;
  lang: LangCode;
  compact?: boolean;
  album?: boolean;
}) {
  const [photoOpen, setPhotoOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  if (!message.photo && !message.audioUrl && !message.videoUrl) return null;

  return (
    <>
      <div className={album ? "family-album-media" : undefined} style={{ marginTop: compact ? '.55rem' : '.75rem', display: 'grid', gap: '.55rem' }}>
        {message.photo && (
          <button
            type="button"
            onClick={() => setPhotoOpen(true)}
            aria-label={t('openPhoto', lang)}
            style={{
              border: '1px solid rgba(0,255,209,.2)', borderRadius: 10, padding: 0,
              background: 'rgba(0,255,209,.035)', overflow: 'hidden', cursor: 'zoom-in',
              width: compact ? 84 : '100%', maxWidth: album ? '100%' : compact ? 84 : 280, textAlign: 'left',
            }}
          >
            <img src={message.photo} alt={t('familyPhoto', lang)} style={{ width: '100%', height: album ? 'auto' : compact ? 72 : 160, objectFit: 'cover', display: 'block' }} />
            {!compact && <span className="album-media-guide" style={{ display: 'flex', alignItems: 'center', gap: '.35rem', padding: '.4rem .55rem', color: 'rgba(239,246,255,.46)', fontSize: '.52rem' }}><Image size={11} /> {t('tapToEnlarge', lang)}</span>}
          </button>
        )}
        {message.audioUrl && (
          <div style={{ padding: compact ? '.55rem' : '.7rem', borderRadius: 10, border: '1px solid rgba(192,132,252,.22)', background: 'rgba(192,132,252,.045)', maxWidth: album ? '100%' : 360 }}>
            <div className="album-media-label" style={{ display: 'flex', alignItems: 'center', gap: '.4rem', color: '#C084FC', fontSize: '.55rem', marginBottom: '.4rem' }}><Mic2 size={13} /> {t('familyVoiceRecording', lang)}</div>
            <AudioPlayer src={message.audioUrl} lang={lang} />
            {!compact && !album && <p className="album-media-guide" style={{ margin: '.45rem 0 0', color: 'rgba(239,246,255,.38)', fontSize: '.51rem', lineHeight: 1.55 }}>{t('voiceLegacyPhrase', lang)}</p>}
          </div>
        )}
        {message.videoUrl && (
          <div style={{ display: 'grid', gap: '.4rem', maxWidth: album ? '100%' : compact ? 96 : 320 }}>
            <button
              type="button"
              onClick={() => setVideoOpen(true)}
              aria-label={t('openVideo', lang)}
              style={{
                border: '1px solid rgba(255,179,71,.24)',
                borderRadius: 10,
                padding: 0,
                background: 'rgba(255,179,71,.04)',
                overflow: 'hidden',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <video
                src={message.videoUrl}
                muted
                playsInline
                preload="metadata"
                style={{ width: '100%', height: album ? 'auto' : compact ? 72 : 180, objectFit: 'cover', display: 'block' }}
              />
              {!compact && <span className="album-media-guide" style={{ display: 'flex', alignItems: 'center', gap: '.35rem', padding: '.4rem .55rem', color: 'rgba(239,246,255,.46)', fontSize: '.52rem' }}><Video size={11} /> {t('tapVideo', lang)}</span>}
            </button>
            {!compact && !album && <p className="album-media-guide" style={{ margin: 0, color: 'rgba(239,246,255,.38)', fontSize: '.51rem', lineHeight: 1.55 }}>{t('videoLegacyPhrase', lang)}</p>}
          </div>
        )}
      </div>

      {photoOpen && message.photo && (
        <MediaDialog label={t('familyPhoto',lang)} closeLabel={t('close',lang)} onClose={()=>setPhotoOpen(false)}>
          <img src={message.photo} alt={t('familyPhoto',lang)} style={{maxWidth:'min(94vw,1000px)',maxHeight:'86vh',objectFit:'contain',borderRadius:12}} />
        </MediaDialog>
      )}
      {videoOpen && message.videoUrl && (
        <MediaDialog label={t('familyVideo',lang)} closeLabel={t('close',lang)} onClose={()=>setVideoOpen(false)}>
          <video src={message.videoUrl} controls playsInline autoPlay style={{maxWidth:'min(94vw,1000px)',maxHeight:'86vh',objectFit:'contain',borderRadius:12,background:'#000'}} />
        </MediaDialog>
      )}
    </>
  );
}
