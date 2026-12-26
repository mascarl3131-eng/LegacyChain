import { useState } from 'react';
import { BookOpen, CalendarDays, Link2, LockKeyhole, MapPin, MessageCircle, X } from 'lucide-react';
import type { Message, TreeNode } from '@/lib/data';
import { t, type LangCode } from '@/lib/i18n';
import { profileCopy, profileExtraCopy } from '@/lib/profileCopy';
import { isProfileMemoryReadable, portraitCandidates } from '@/lib/profileMemories';
import MessageMedia from '@/components/MessageMedia';
import './family-profile.css';

export const memberInitials=(name:string)=>name.trim().split(/\s+/u).slice(0,2).map(part=>Array.from(part)[0]).join('').toLocaleUpperCase();

type Props={
  member:TreeNode; lang:LangCode; generation:string; country?:string;
  memories:Message[]; connections:TreeNode[]; sample:boolean; viewerId:string|null;
  onSelect:(id:number)=>void; onClose:()=>void; onRead:(message:Message)=>void;
  detailFor:(node:TreeNode)=>string;
};

export default function FamilyMemberProfile({member,lang,generation,country,memories,connections,sample,viewerId,onSelect,onClose,onRead,detailFor}:Props){
  const copy=profileCopy(lang);
  const extra=profileExtraCopy(lang);
  const portrait=portraitCandidates(member,memories,viewerId).find(item=>item.id===member.portraitMemoryId)?.photo;
  const [failedPhoto,setFailedPhoto]=useState<string|null>(null);
  const number=new Intl.NumberFormat(lang,{useGrouping:false});
  return <section id="tree-selected-profile" className="glass-card member-profile" tabIndex={-1} aria-labelledby="member-profile-name">
    <div className="member-profile-header">
      <span className="member-profile-portrait" aria-hidden="true" data-generation={Math.abs(member.gen)%3}>{portrait&&failedPhoto!==portrait?<img src={portrait} alt="" onError={()=>setFailedPhoto(portrait)}/>:memberInitials(member.n)}</span>
      <div className="member-profile-headline">
        <p className="member-profile-overline">{copy.profile}</p>
        <h3 id="member-profile-name" dir="auto">{member.n}</h3>
        <p>{generation}{viewerId&& <> <span aria-hidden="true">·</span> {member.userId ? copy.accountLinked : copy.accountUnlinked}</>}</p>
      </div>
      <button type="button" className="member-profile-close btn-sec" aria-label={t('close',lang)} onClick={onClose}><X size={18} aria-hidden="true"/></button>
    </div>
    <div className="member-profile-content">
      {sample&&<p className="member-profile-note">{copy.sampleNote}</p>}
      <div className="member-profile-details">
        <h4>{copy.details}</h4>
        <dl>
          <div><dt><CalendarDays size={17} aria-hidden="true"/>{t('birthYear',lang)}</dt><dd>{Number.isInteger(member.b)&&member.b>0?number.format(member.b):t('atlasUnknown',lang)}</dd></div>
          <div><dt><MapPin size={17} aria-hidden="true"/>{copy.birthCountry}</dt><dd>{country??t('atlasUnknown',lang)}</dd></div>

        </dl>
      </div>
      {member.biography&&<div className="member-profile-biography"><h4>{extra.bio}</h4><p dir="auto">{member.biography}</p></div>}
      {!!connections.length&&<div className="member-profile-connections">
        <h4><Link2 size={17} aria-hidden="true"/>{copy.connections}<span className="member-profile-counter">{number.format(connections.length)}</span></h4>
        <ul>{connections.map(node=><li key={node.id}><button type="button" onClick={()=>onSelect(node.id)}>
          <span className="member-connection-initials" aria-hidden="true">{memberInitials(node.n)}</span>
          <span><strong dir="auto">{node.n}</strong><small>{detailFor(node)}</small></span>
        </button></li>)}</ul>
      </div>}
      <div className="member-profile-memories">
        <h4><MessageCircle size={18} aria-hidden="true"/>{sample?copy.fixtureMemories:copy.linkedMemories}<span className="member-profile-counter">{number.format(memories.length)}</span></h4>
        {!sample&&<p className="member-profile-note">{viewerId?(member.userId?copy.recordedOnly:copy.linkRequired):copy.noIdentity}</p>}
        {memories.length>0?<ul>{memories.slice().sort((a,b)=>b.y-a.y).map(message=>{
          const readable=isProfileMemoryReadable(message,viewerId);
          return <li className="member-profile-memory" key={message.id}>
            <div className="member-profile-memory-date">
              {readable?<BookOpen size={17} aria-hidden="true"/>:<LockKeyhole size={17} aria-hidden="true"/>}
              <time>{number.format(message.y)}</time>
              {message.lock!=null&&<span>{t('sealedUntil',lang)} {number.format(message.lock)}</span>}
            </div>
            {readable?<><p dir="auto">{message.text}</p><MessageMedia message={message} lang={lang} compact/>
              <button className="btn-sec member-profile-read" type="button" onClick={()=>onRead(message)}><BookOpen size={15} aria-hidden="true"/>{t('read',lang)}</button></>:null}
          </li>;
        })}</ul>:<p className="member-profile-empty">{t('noMessages',lang)}</p>}
      </div>
    </div>
  </section>;
}
