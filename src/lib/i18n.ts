import english from './locales/en.json';

export type LangCode = 'en' | 'fr' | 'es' | 'pt' | 'de' | 'it' | 'ar' | 'zh' | 'ja' | 'ko' | 'ru' | 'hi' | 'sw' | 'nl';

export const LANGS: Record<LangCode, { code: LangCode; label: string; flag: string }> = {
  en: { code: 'en', label: 'English', flag: '🇬🇧' },
  fr: { code: 'fr', label: 'Français', flag: '🇫🇷' },
  es: { code: 'es', label: 'Español', flag: '🇪🇸' },
  pt: { code: 'pt', label: 'Português', flag: '🇧🇷' },
  de: { code: 'de', label: 'Deutsch', flag: '🇩🇪' },
  it: { code: 'it', label: 'Italiano', flag: '🇮🇹' },
  ar: { code: 'ar', label: 'العربية', flag: '🇸🇦' },
  zh: { code: 'zh', label: '中文', flag: '🇨🇳' },
  ja: { code: 'ja', label: '日本語', flag: '🇯🇵' },
  ko: { code: 'ko', label: '한국어', flag: '🇰🇷' },
  ru: { code: 'ru', label: 'Русский', flag: '🇷🇺' },
  hi: { code: 'hi', label: 'हिन्दी', flag: '🇮🇳' },
  sw: { code: 'sw', label: 'Kiswahili', flag: '🇰🇪' },
  nl: { code: 'nl', label: 'Nederlands', flag: '🇳🇱' },
};

type Dictionary = Readonly<Record<string, string>>;
const translations = new Map<LangCode, Dictionary>([['en', english]]);
const pending = new Map<LangCode, Promise<void>>();
// Optional English strings are registered by the lazy feature module itself.
export function registerEnglishFeature(dictionary:Dictionary){translations.set('en',{...translations.get('en'),...dictionary});}
const loaders: Record<Exclude<LangCode,'en'>, () => Promise<{default: Dictionary}>> = {
  fr: () => import('./locales/fr.json'),
  es: () => import('./locales/es.json'),
  pt: () => import('./locales/pt.json'),
  de: () => import('./locales/de.json'),
  it: () => import('./locales/it.json'),
  ar: () => import('./locales/ar.json'),
  zh: () => import('./locales/zh.json'),
  ja: () => import('./locales/ja.json'),
  ko: () => import('./locales/ko.json'),
  ru: () => import('./locales/ru.json'),
  hi: () => import('./locales/hi.json'),
  sw: () => import('./locales/sw.json'),
  nl: () => import('./locales/nl.json'),
};

const TRANSLATION_ALIASES: Record<string, string> = {
  "familyPremiumDesc": "familyPremiumDescVideo",
  "familyPremiumVoices": "familyPremiumVoicesVideo",
  "familyMediaGalleryDesc": "familyMediaGalleryDescVideo",
  "noFamilyMedia": "noFamilyMediaVideo",
  "f2": "f2Video"
};

export function getPreferredLanguage(): LangCode {
  try {
    const saved = localStorage.getItem('legacychain-language');
    if (saved && Object.hasOwn(LANGS, saved)) return saved as LangCode;
  } catch { /* Storage can be restricted; use browser locale instead. */ }
  const candidates = typeof navigator !== 'undefined' ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const locale of candidates) {
    const exact = locale.toLowerCase().split('-')[0];
    if (Object.hasOwn(LANGS, exact)) return exact as LangCode;
  }
  return 'en';
}

export function isLanguageReady(lang: LangCode) {
  return translations.has(lang);
}

export function loadLanguage(lang: LangCode): Promise<void> {
  if (translations.has(lang)) return Promise.resolve();
  if (!Object.hasOwn(loaders, lang)) return Promise.reject(new Error('Unsupported language'));
  const existing = pending.get(lang);
  if (existing) return existing;
  const promise = loaders[lang as Exclude<LangCode,'en'>]().then(module => {
    translations.set(lang, module.default);
  }).finally(() => { pending.delete(lang); });
  pending.set(lang, promise);
  return promise;
}

export function t(key: string, lang: LangCode): string {
  const lookupKey = Object.hasOwn(TRANSLATION_ALIASES,key) ? TRANSLATION_ALIASES[key] : key;
  const dictionary = translations.get(lang);
  const selected = dictionary && Object.hasOwn(dictionary,lookupKey) ? dictionary[lookupKey] : undefined;
  const englishFallback=translations.get('en') ?? english;
  const fallback=Object.hasOwn(englishFallback,lookupKey)?(englishFallback as Dictionary)[lookupKey]:undefined;
  return selected || fallback || key;
}

export const OB_WORDS: Record<LangCode, string> = {
  en: 'FAMILY', fr: 'FAMILLE', es: 'FAMILIA', pt: 'FAMÍLIA', de: 'FAMILIE', it: 'FAMIGLIA',
  ar: 'عائلة', zh: '家族', ja: '家族', ko: '가족', ru: 'СЕМЬЯ', hi: 'परिवार', sw: 'FAMILIA', nl: 'FAMILIE',
};

export const TYPEWRITER_PHRASES: Record<LangCode, string[]> = {
  en: ['What will you leave behind?', 'What echoes through time?', 'A legacy starts today.'],
  fr: ['Que laisserez-vous derrière vous ?', "Qu'est-ce qui résonne ?", 'Un héritage commence aujourd\'hui.'],
  es: ['¿Qué dejarás atrás?', '¿Qué resuena en el tiempo?', 'Un legado empieza hoy.'],
  pt: ['O que você deixará?', 'O que ecoa no tempo?', 'Um legado começa hoje.'],
  de: ['Was werden Sie hinterlassen?', 'Was hallt durch die Zeit?', 'Ein Erbe beginnt heute.'],
  it: ['Cosa lascerai dietro?', 'Cosa risuona nel tempo?', 'Un lascito inizia oggi.'],
  ar: ['ماذا ستترك وراءك؟', 'ماذا يصدى عبر الزمن؟', 'إرث يبدأ اليوم.'],
  zh: ['你将留下什么？', '什么能穿越时光？', '传承从今天开始。'],
  ja: ['何を残しますか？', '時を超えて響くものは？', '遺産は今日始まる。'],
  ko: ['무엇을 남길 것인가?', '시간을 넘어 울리는 것은?', '유산은 오늘 시작된다.'],
  ru: ['Что вы оставите после себя?', 'Что эхом звучит сквозь время?', 'Наследие начинается сегодня.'],
  hi: ['आप क्या छोड़ जाएंगे?', 'समय में क्या गूंजता है?', 'विरासत आज शुरू होती है।'],
  sw: ['Utaacha nini nyuma yako?', 'Nini linalosikika kupitia wakati?', 'Urithi huanza leo.'],
  nl: ['Wat laat je achter?', 'Wat weerkaatst door de tijd?', 'Een nalatenschap begint vandaag.'],
};
