import type {Message} from './data';
import type {LangCode} from './i18n';

/** A visual state only. The server, not the browser clock, controls access. */
export function capsulePresentation(message:Pick<Message,'type'|'lock'>,lang:LangCode,currentYear=new Date().getUTCFullYear()) {
  const capsule=message.type==='capsule'||message.lock!=null;
  const year=message.lock;
  const validYear=typeof year==='number'&&Number.isInteger(year)&&year>=1900&&year<=2300;
  if(!capsule)return null;
  return {
    sealed:!validYear||year>currentYear,
    date:validYear?new Intl.DateTimeFormat(lang,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,0,1))):null
  };
}
