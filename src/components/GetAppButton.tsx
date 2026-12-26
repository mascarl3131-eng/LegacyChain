import { useState } from 'react';
import { Download,Share } from 'lucide-react';
import { useInstallApp } from '@/lib/installApp';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import InstallHelpDialog from './InstallHelpDialog';
import './install-app.css';

type GetAppButtonProps={variant?:'landing'|'menu'};
export default function GetAppButton({variant='landing'}:GetAppButtonProps){
  const {lang,setSideMenuOpen}=useStore();
  const {platform,isStandalone,isInstalled,busy,install}=useInstallApp();
  const [help,setHelp]=useState(false);
  if(isStandalone||isInstalled||import.meta.env.MODE==='demo')return null;
  const isMenu=variant==='menu';
  async function handleClick(){
    const result=await install();
    if(result==='help'){
      if(isMenu)setSideMenuOpen(false);
      setHelp(true);
    }
  }
  return <div className={'get-app-wrap get-app-'+variant}>
    <button type="button" className="get-app-button" disabled={busy} onClick={()=>void handleClick()}>
      {platform==='ios'?<Share size={18} aria-hidden="true"/>:<Download size={18} aria-hidden="true"/>}
      {t('installAppTitle',lang)}
    </button>
    {help&&<InstallHelpDialog lang={lang} platform={platform} onClose={()=>setHelp(false)}
      returnFocusSelector={isMenu?'.workspace-menu-toggle':'.get-app-landing .get-app-button'}/>}
  </div>;
}
