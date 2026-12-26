import { useSyncExternalStore } from 'react';

export interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
type InstallResult='accepted'|'dismissed'|'help'|'busy';
export type InstallPlatform='ios'|'android'|'desktop'|'mac';

export function isIosDevice() {
  if(typeof navigator==='undefined')return false;
  // iPadOS often presents a desktop macOS user agent.
  return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (/macintosh|macintel/i.test(navigator.userAgent+' '+navigator.platform)&&navigator.maxTouchPoints>1);
}
export function installPlatform():InstallPlatform {
  if(isIosDevice())return 'ios';
  const agent=typeof navigator==='undefined'?'':navigator.userAgent;
  if(/android/i.test(agent))return 'android';
  if(/macintosh/i.test(agent)&&/safari/i.test(agent)&&!/chrome|chromium|edg|crios|opr|firefox/i.test(agent))return 'mac';
  return 'desktop';
}
export function isStandaloneApp() {
  if(typeof window==='undefined')return false;
  return ['standalone','minimal-ui','fullscreen','window-controls-overlay'].some(mode=>window.matchMedia('(display-mode: '+mode+')').matches)
    || (navigator as Navigator & {standalone?:boolean}).standalone===true || /electron/i.test(navigator.userAgent);
}

type Snapshot={event:InstallEvent|null;busy:boolean;installed:boolean;standalone:boolean};
let snapshot:Snapshot={event:null,busy:false,installed:false,standalone:isStandaloneApp()};
const subscribers=new Set<()=>void>();
function update(next:Partial<Snapshot>){
  snapshot={...snapshot,...next};subscribers.forEach(listener=>listener());
}
function subscribe(listener:()=>void) {
  subscribers.add(listener);return()=>{subscribers.delete(listener);};
}
const getSnapshot=()=>snapshot;
if(typeof window!=='undefined'){
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    if(!snapshot.installed&&!snapshot.standalone)update({event:event as InstallEvent});
  });
  window.addEventListener('appinstalled',()=>update({event:null,installed:true,busy:false}));
  for(const mode of ['standalone','minimal-ui','fullscreen','window-controls-overlay']){
    const media=window.matchMedia('(display-mode: '+mode+')');
    media.addEventListener?.('change',()=>update({standalone:isStandaloneApp()}));
  }
  window.addEventListener('pageshow',()=>update({standalone:isStandaloneApp()}));
}

// There may be a landing button, menu button and home banner simultaneously.
// Consume the browser event synchronously before awaiting the one-use prompt.
async function requestInstall():Promise<InstallResult>{
  if(snapshot.installed||snapshot.standalone)return 'accepted';
  if(snapshot.busy)return 'busy';
  const event=snapshot.event;
  if(!event)return 'help';
  update({event:null,busy:true});
  try{
    await event.prompt();
    const choice=await event.userChoice;
    if(choice.outcome==='accepted'){update({installed:true,event:null});return 'accepted';}
    return 'dismissed';
  }catch{return 'help';}
  finally{update({busy:false});}
}

export function useInstallApp(){
  const state=useSyncExternalStore(subscribe,getSnapshot,getSnapshot);
  return {
    canInstall:!!state.event,
    busy:state.busy,
    isInstalled:state.installed,
    isStandalone:state.standalone,
    platform:installPlatform(),
    install:requestInstall,
  };
}
