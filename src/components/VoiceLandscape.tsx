// Decorative woodcut. No markers or information from the public map.
export default function VoiceLandscape() {
  return <svg className="voice-landscape" viewBox="0 0 520 220" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="v2-sky" x2="0" y2="1">
        <stop stopColor="var(--sky-top)"/><stop offset=".72" stopColor="var(--sky-low)"/>
      </linearGradient>
      <linearGradient id="v2-mist">
        <stop stopColor="white" stopOpacity="0"/><stop offset=".45" stopColor="white"/>
      </linearGradient>
      <mask id="v2-fade"><path fill="url(#v2-mist)" d="M0 0h520v220H0z"/></mask>
      <pattern id="v2-lines" width="6" height="4" patternUnits="userSpaceOnUse">
        <path d="M0 1h6" stroke="var(--sun)" opacity=".25" strokeWidth=".8"/>
      </pattern>
      <path id="v2-fir" d="M0 0l-3 13 2-1-5 10 3-1-6 11 4-2-7 13 11-3v9h2v-9l11 3-7-13 4 2-6-11 3 1-5-10 2 1Z"/>
    </defs>
    <g mask="url(#v2-fade)">
      <path d="M0 0h520v220H0z" fill="url(#v2-sky)"/>
      <g stroke="var(--sun)" fill="none" strokeWidth=".8">
        <circle cx="337" cy="106" r="87" opacity=".52"/>
        <circle cx="337" cy="106" r="93" strokeDasharray="1 5"/>
        <circle cx="337" cy="106" r="127" opacity=".3"/>
        <path d="M130 77h92m-35 8h75m145-9h75m-50-8h77M287 31v14m-7-7h14m113 8v10m-5-5h10" />
      </g>
      <circle cx="337" cy="106" r="47" fill="var(--sun)"/>
      <path fill="var(--far-ridge)" d="M0 123L110 92 150 110 185 95 210 107 259 82 277 98 290 91 332 124 377 95 395 107 459 72 520 95V200H0Z"/>
      <path fill="var(--ridge)" d="M0 105L148 89 216 116 235 109 298 139 342 133 432 98 451 106 520 74V201H0Z"/>
      <path fill="var(--lake)" d="M0 143H520V220H0z"/>
      <path fill="url(#v2-lines)" d="M0 144H520V220H0z"/>
      <path stroke="var(--sun)" fill="none" d="M307 145h56m-70 4h56m-26 5h46m-55 3h26m-12 5h18m-30 4h42m-27 6h20m-34 5h22m-5 5h9m-23 5h29" />
      <g fill="var(--front-ridge)">
        <path d="M0 104L144 124 203 147 286 159 159 166 0 158ZM520 95L461 122 421 136 361 150 489 161H520Z"/>
        {Array.from({length:34},(_,i)=><use key={i} href="#v2-fir" transform={`translate(${392+i*4} ${144-i*1.35}) scale(${.21+(i%5)*.04+i*i*.00081}) translate(0 -42)`}/>)}
        <path d="M0 167Q225 158 305 197L423 220H0ZM520 153Q434 163 389 193L278 220H520Z"/>
        {Array.from({length:26},(_,i)=><use key={i} href="#v2-fir" transform={`translate(${124+i*7} ${175+i*.98}) scale(${.35+(26-i)*.025+Math.sin(i*5)*.19}) translate(0 -39)`}/>)}
        <use href="#v2-fir" transform="translate(480 88) scale(2.2)"/>
        <use href="#v2-fir" transform="translate(508 52) scale(3)"/>
      </g>
      <path d="M225 52q8 0 12 5 5-8 16-9m7 14q6 0 9 4 3-6 12-7m95-23q5 0 8 4 4-6 11-7" fill="none" stroke="var(--bird)" strokeWidth="2" strokeLinecap="round"/>
    </g>
  </svg>;
}
