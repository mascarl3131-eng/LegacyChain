import { CalendarClock, Check, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { t } from '@/lib/i18n';
import type { LangCode } from '@/lib/i18n';
import './unlock-year-picker.css';

const DELAYS = [1, 5, 10, 18, 25];

export default function UnlockYearPicker({lang, value, onChange, required = false}: {
  lang: LangCode;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  // The backend uses UTC at the new-year boundary.
  const currentYear = new Date().getUTCFullYear();
  const selectedYear = Number(value);
  const valid = Number.isInteger(selectedYear) && selectedYear > currentYear && selectedYear <= 2300;
  const date = valid ? new Intl.DateTimeFormat(lang, {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}).format(new Date(Date.UTC(selectedYear, 0, 1))) : null;
  return (
    <div className="unlock-year-picker">
      {!required && <button type="button" className="unlock-no-lock" aria-pressed={!value} onClick={() => onChange('')}>
        <span><LockKeyholeOpen size={17} aria-hidden="true"/>{t('noTimeLock',lang)}</span>
        {!value && <Check size={17} aria-hidden="true"/>}
      </button>}
      <div className="unlock-presets">
        {DELAYS.filter(delay=>currentYear+delay<=2300).map(delay => {
          const year=currentYear+delay;
          return <button type="button" key={delay} aria-pressed={selectedYear===year} onClick={()=>onChange(String(year))}>
            <strong>{new Intl.NumberFormat(lang,{useGrouping:false}).format(year)}</strong>
            <span>+{delay} {t('yearsShort',lang)}</span>
          </button>;
        })}
      </div>
      <div className="unlock-select">
        <CalendarClock size={19} aria-hidden="true"/>
        <select aria-label={t('chooseExactYear',lang)} aria-required={required} className="form-select" value={valid?value:''} onChange={event=>onChange(event.target.value)}>
          <option value="" disabled={required}>{t('chooseExactYear',lang)}</option>
          {Array.from({length:Math.max(0,Math.min(126,2300-currentYear))},(_,index)=>currentYear+1+index).map(year=><option key={year} value={year}>{year}</option>)}
          {valid&&selectedYear>currentYear+126&&<option value={selectedYear}>{selectedYear}</option>}
        </select>
      </div>
      <div className="unlock-date-note" data-selected={valid} aria-live="polite">
        {valid?<LockKeyhole size={17} aria-hidden="true"/>:<CalendarClock size={17} aria-hidden="true"/>}
        <span>{valid?<>{t('unlockYr',lang)} <strong>{date}</strong><small>{t('capsuleUtc',lang)}</small></>:required?t('capsuleChooseYear',lang):t('noTimeLock',lang)}</span>
      </div>
    </div>
  );
}
