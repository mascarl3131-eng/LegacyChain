import { useEffect,useRef,useState } from 'react';
import { Languages } from 'lucide-react';
import { t,type LangCode } from '@/lib/i18n';
import { translateVoiceLocally } from '@/lib/voiceTranslation';

export default function VoiceTranslation({text,source,lang,demoTranslation}:{text:string;source:string;lang:LangCode;demoTranslation?:string}) {
  const [translated,setTranslated]=useState(false);
  const [pending,setPending]=useState(false);
  const [status,setStatus]=useState<'error'|'already'|null>(null);
  const [progress,setProgress]=useState<number|null>(null);
  const [result,setResult]=useState<string|null>(null);
  const request=useRef<AbortController|null>(null);
  const timeout=useRef<number|undefined>(undefined);
  const clearTimeoutRef=()=>window.clearTimeout(timeout.current);
  useEffect(()=>()=>{request.current?.abort();window.clearTimeout(timeout.current);},[]);
  const toggle=async()=>{
    if (request.current) {
      request.current.abort();request.current=null;clearTimeoutRef();setPending(false);setProgress(null);setTranslated(false);setStatus(null);return;
    }
    if(translated) {setTranslated(false);setStatus(null);return;}
    if(result!==null) {setTranslated(true);setStatus(null);return;}
    if(demoTranslation!==undefined){
      if(demoTranslation===text){setStatus(current=>current==='already'?null:'already');return;}
      setResult(demoTranslation);setTranslated(true);setStatus(null);return;
    }
    const controller=new AbortController();request.current=controller;
    setPending(true);setProgress(null);setStatus(null);
    const guard=()=>{
      clearTimeoutRef();
      timeout.current=window.setTimeout(()=>{
        if(request.current!==controller)return;
        request.current=null;controller.abort();setPending(false);setProgress(null);setStatus('error');
      },60000);
    };
    guard();
    try{
      const next=await translateVoiceLocally(text,source,lang,controller.signal,percent=>{if(request.current===controller){setProgress(percent);guard();}});
      if(controller.signal.aborted||request.current!==controller)return;
      if(next.originalLanguage){setStatus('already');return;}
      setResult(next.text);setTranslated(true);
    }catch{
      if(!controller.signal.aborted&&request.current===controller)setStatus('error');
    }finally{
      if(request.current===controller){clearTimeoutRef();request.current=null;setPending(false);setProgress(null);}
    }
  };
  return <div className="voice-translation">
    <p className="voice-body" lang={translated?lang:source||undefined} dir="auto">{translated?result:text}</p>
    <div className="voice-translate-row">
      <button type="button" className="voice-translate" aria-pressed={translated} aria-busy={pending} onClick={()=>void toggle()}>
        <Languages size={17} strokeWidth={1.7} aria-hidden="true"/><span>{t('translateVoice',lang)}</span>
      </button>
      <span role="status" className="voice-translation-status">
        {pending?(progress===null?t('voiceTranslating',lang):t('voiceTranslating',lang)+' '+progress+'%'):translated?t('voiceTranslated',lang):status==='error'?t('voiceTranslationUnavailable',lang):status==='already'?t('voiceAlreadyLanguage',lang):''}
      </span>
    </div>
  </div>;
}
