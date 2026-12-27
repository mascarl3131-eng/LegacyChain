import { LockKeyhole, MailOpen, LockKeyholeOpen } from 'lucide-react';
import type { Message } from '@/lib/data';
import { t,type LangCode } from '@/lib/i18n';
import { capsulePresentation } from '@/lib/capsulePresentation';

export default function CapsuleCover({message,lang,draft=false}:{message:Pick<Message,'type'|'lock'>;lang:LangCode;draft?:boolean}) {
  const state=capsulePresentation(message,lang);
  if(!state)return null;
  return <div className="capsule-cover" data-sealed={!draft && state.sealed} data-draft={draft}>
    <svg className="capsule-envelope" viewBox="0 0 160 105" aria-hidden="true" focusable="false">
      <rect className="capsule-envelope-stock" x="7" y="9" width="146" height="86" rx="7"/>
      <path className="capsule-envelope-fold" d="M8 93L60 45H100L152 93 M8 13L80 65L152 13"/>
      {!draft && state.sealed ? <circle className="capsule-wax" cx="80" cy="62" r="17"/> : <path className="capsule-envelope-open" d="M8 13L80 2L152 13L80 57Z"/>}
    </svg>
    <div className="capsule-cover-copy">
      <span className="capsule-cover-kicker">{draft?<LockKeyholeOpen size={16} aria-hidden="true"/>:state.sealed?<LockKeyhole size={16} aria-hidden="true"/>:<MailOpen size={16} aria-hidden="true"/>}{t(draft?'draftLabel':'capsule',lang)}</span>
      <strong>{state.date??t('capsuleNoDate',lang)}</strong>
      <p>{draft?t('capsuleDraftNotice',lang):state.sealed?t('capsuleStillSealed',lang):t('capsuleFutureMemory',lang)}</p>
    </div>
  </div>;
}
