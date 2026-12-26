import {t, type LangCode} from './i18n';
import { familyExamples } from './demoTranslations';

export interface Message {
  id: string;
  authorId?: string;
  a: string;
  y: number;
  text: string;
  e: 'hope' | 'love' | 'wisdom' | 'memory' | 'warning';
  type: 'standard' | 'birth' | 'capsule';
  lock: number | null;
  baby?: string | null;
  dy?: number | null;
  audioUrl?: string | null;
  photo?: string | null;
  videoUrl?: string | null;
  canEdit?: boolean;
}

export interface HumanityMessage {
  id: string;
  a: string;
  c: string;
  f: string;
  text: string;
  e: 'hope' | 'love' | 'wisdom' | 'memory' | 'warning' | 'peace';
  y: number;
  likes: number;
}

export interface Challenge {
  id: string;
  q: string;
  ans: { a: string; y: number; text: string }[];
}

export interface TreeNode {
  id: number;
  userId?: string;
  birthCountry?: string;
  biography?: string;
  portraitMemoryId?: string;
  n: string;
  b: number;
  x: number;
  y: number;
  gen: number;
}

export interface OriginRow {
  c: string;
  p: number;
}

export interface BookField {
  l: string;
  p: string;
}

export interface BookChapter {
  t: string;
  s: string;
  fields: BookField[];
}

export const BANNED_WORDS = ['hate', 'kill', 'murder', 'racist', 'fuck', 'shit', 'bitch', 'terrorist'];

export const TICKER_MSGS = [
  { f: '🇸🇳', t: 'Senegal · 2025 — "I hope you have solved hunger."' },
  { f: '🇯🇵', t: 'Japan · 2025 — "My daughter was just born. Take care of her."' },
  { f: '🇺🇦', t: 'Ukraine · 2025 — "We were in a war. I hope you no longer know this."' },
  { f: '🇧🇷', t: 'Brazil · 2025 — "The forest I loved is disappearing."' },
  { f: '🇦🇺', t: 'Australia · 2025 — "The oceans were rising. How are they now?"' },
  { f: '🇳🇬', t: 'Nigeria · 2025 — "I am young, scared, and hopeful. Both at once."' },
  { f: '🇨🇦', t: 'Canada · 2025 — "Does love still exist where you are?"' },
  { f: '🇮🇳', t: 'India · 2025 — "We were 8 billion. How many are you now?"' },
  { f: '🇫🇷', t: 'France · 2025 — "We were afraid of the future. Did you find peace?"' },
  { f: '🇩🇪', t: 'Germany · 2025 — "We tried to remember our history. Do not forget yours."' },
];

const familyDemoData: Record<LangCode, Message[]> = {
    en: [
      { id: '1', a: 'Marie', y: 1987, text: "To whoever reads this: I planted an oak tree the day you were born. I hope it is still standing.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Robert', y: 2001, text: "When the towers fell, I held your grandmother's hand and thought of all of you, unborn. Did we build the world you deserved?", e: 'memory', type: 'standard', lock: null },
      { id: '3', a: 'Jean', y: 2024, text: "To Lucas, my firstborn. Love is not something you feel — it is something you do, every single day.", e: 'love', type: 'birth', lock: null, baby: 'Lucas', dy: 2042 },
      { id: '4', a: 'Sophie', y: 2024, text: "Sealed for our 50th reunion. If you read this in 2074 — the family is still here.", e: 'wisdom', type: 'standard', lock: 2074 },
    ],
    fr: [
      { id: '1', a: 'Marie', y: 1987, text: "À qui lira ceci : j'ai planté un chêne le jour de ta naissance. J'espère qu'il est encore debout.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Robert', y: 2001, text: "Quand les tours sont tombées, j'ai tenu la main de ta grand-mère. Avons-nous construit le monde que vous méritiez ?", e: 'memory', type: 'standard', lock: null },
      { id: '3', a: 'Jean', y: 2024, text: "À Lucas, mon premier enfant. L'amour n'est pas quelque chose qu'on ressent — c'est quelque chose qu'on fait.", e: 'love', type: 'birth', lock: null, baby: 'Lucas', dy: 2042 },
      { id: '4', a: 'Sophie', y: 2024, text: "Scellé pour notre 50e réunion. Si tu lis ceci en 2074 — la famille est encore là.", e: 'wisdom', type: 'standard', lock: 2074 },
    ],
    es: [
      { id: '1', a: 'María', y: 1987, text: "A quien lea esto: planté un roble el día de tu nacimiento. Espero que siga en pie.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Roberto', y: 2001, text: "Cuando cayeron las torres, tomé la mano de tu abuela y pensé en todos vosotros, aún no nacidos.", e: 'memory', type: 'standard', lock: null },
      { id: '3', a: 'Juan', y: 2024, text: "Para Lucas, mi primogénito. El amor no es algo que sientes, es algo que haces cada día.", e: 'love', type: 'birth', lock: null, baby: 'Lucas', dy: 2042 },
    ],
    pt: [
      { id: '1', a: 'Maria', y: 1987, text: "A quem ler isto: plantei um carvalho no dia do teu nascimento. Espero que ainda esteja de pé.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Roberto', y: 2001, text: "Quando as torres caíram, segurei a mão da tua avó e pensei em todos vocês, ainda não nascidos.", e: 'memory', type: 'standard', lock: null },
    ],
    de: [
      { id: '1', a: 'Marie', y: 1987, text: "An den, der das liest: Ich habe am Tag deiner Geburt eine Eiche gepflanzt. Ich hoffe, sie steht noch.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Robert', y: 2001, text: "Als die Türme fielen, hielt ich die Hand deiner Großmutter und dachte an euch alle, ungeboren.", e: 'memory', type: 'standard', lock: null },
    ],
    it: [
      { id: '1', a: 'Maria', y: 1987, text: "A chi leggerà questo: ho piantato una quercia il giorno della tua nascita. Spero sia ancora lì.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Roberto', y: 2001, text: "Quando le torri caddero, tenni la mano di tua nonna e pensai a tutti voi, non ancora nati.", e: 'memory', type: 'standard', lock: null },
    ],
    ar: [
      { id: '1', a: 'مريم', y: 1987, text: "لمن يقرأ هذا: غرست بلوطاً يوم ولادتك. أمل أنه لا يزال قائماً.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'روبرت', y: 2001, text: "عندما سقطت الأبراج، أمسكت يد جدتك وفكرت بكم جميعاً، ولم تولدوا بعد.", e: 'memory', type: 'standard', lock: null },
    ],
    zh: [
      { id: '1', a: '玛丽', y: 1987, text: "致读到这段文字的人：你出生的那天我种下了一棵橡树。希望它还在那里。", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: '罗伯特', y: 2001, text: "当双塔倒塌时，我握着你的祖母的手，想着你们所有人，还未出生的你们。", e: 'memory', type: 'standard', lock: null },
    ],
    ja: [
      { id: '1', a: 'マリー', y: 1987, text: "これを読む人へ：あなたが生まれた日に、私は楢の木を植えました。まだそこにあることを願います。", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'ロバート', y: 2001, text: "塔が倒れた時、私はあなたの祖母の手を握り、まだ生まれていないあなたたちのことを考えました。", e: 'memory', type: 'standard', lock: null },
    ],
    ko: [
      { id: '1', a: '마리', y: 1987, text: "이 글을 읽는 이에게: 당신이 태어난 날 나는 참나무를 심었습니다. 아직 서 있기를 바랍니다.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: '로버트', y: 2001, text: "탑이 물러질 때, 나는 당신의 할머니의 손을 잡고 아직 태어나지 않은 당신들 모두를 생각했습니다.", e: 'memory', type: 'standard', lock: null },
    ],
    ru: [
      { id: '1', a: 'Мария', y: 1987, text: "Тому, кто это читает: я посадила дуб в день твоего рождения. Надеюсь, он всё ещё стоит.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Роберт', y: 2001, text: "Когда башни упали, я держала руку твоей бабушки и думала о вас всех, нерождённых.", e: 'memory', type: 'standard', lock: null },
    ],
    hi: [
      { id: '1', a: 'मेरी', y: 1987, text: "जो भी यह पढ़े: मैंने तुम्हारे जन्म के दिन एक बांज का पेड़ लगाया था। उम्मीद है वो अब भी खड़ा हो।", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'रॉबर्ट', y: 2001, text: "जब टावर गिरे, मैंने तुम्हारी दादी का हाथ पकड़ा और तुम सबके बारे में सोचा, अजन्मे।", e: 'memory', type: 'standard', lock: null },
    ],
    sw: [
      { id: '1', a: 'Maria', y: 1987, text: "Kwa yeyote atakayesoma hii: Nilipanda mti wa mwaloni siku uliyozaliwa. Natumaini bado umesimama.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Robert', y: 2001, text: "Whengu mnara ulianguka, nilishika mkono wa bibi yako na kufikiria nyinyi nyote, ambao hamjazaliwa.", e: 'memory', type: 'standard', lock: null },
    ],
    nl: [
      { id: '1', a: 'Marie', y: 1987, text: "Aan wie dit leest: ik heb een eik geplant op de dag dat jij geboren bent. Ik hoop dat hij er nog staat.", e: 'hope', type: 'standard', lock: null },
      { id: '2', a: 'Robert', y: 2001, text: "Toen de torens vielen, hield ik de hand van je grootmoeder vast en dacht aan jullie allen, ongeboren.", e: 'memory', type: 'standard', lock: null },
    ],
};

export function getDemoMsgs(lang: LangCode): Message[] {
  const local=familyDemoData[lang];
  return familyDemoData.en.map(base=>{
    const existing=local.find(item=>item.id===base.id);
    const extra=lang==='en'||lang==='fr'?undefined:familyExamples[lang]?.[Number(base.id)-3];
    // Stable fictional tree names across locales.
    return {...base,text:existing?.text??extra??base.text};
  });
}

const familySampleSignatures=new Set<string>();
const sampleSignature=(item:Message)=>JSON.stringify([item.id,item.a,item.y,item.text,item.e,item.type,item.lock,item.baby??null,item.dy??null]);
for(const code of Object.keys(familyDemoData) as LangCode[]){
  for(const item of [...familyDemoData[code],...getDemoMsgs(code)])familySampleSignatures.add(sampleSignature(item));
}
// Switch language only for untouched, known fictional guest samples.
export function localizeGuestMessages(items:Message[],lang:LangCode):Message[]{
  const byId=new Map(getDemoMsgs(lang).map(item=>[item.id,item]));
  return items.map(item=>{
    if(item.authorId||item.photo||item.audioUrl||item.videoUrl||!familySampleSignatures.has(sampleSignature(item)))return item;
    const localized=byId.get(item.id);
    return localized?{...item,a:localized.a,text:localized.text}:item;
  });
}

const humanityDemoData:HumanityMessage[] = [
  {
    "id": "1",
    "a": "A voice from Senegal",
    "c": "Senegal",
    "f": "🇸🇳",
    "text": "I live in a world where we still fight for food. I hope you have solved that.",
    "e": "hope",
    "y": 2025,
    "likes": 47
  },
  {
    "id": "2",
    "a": "A voice from Japan",
    "c": "Japan",
    "f": "🇯🇵",
    "text": "My daughter was just born. I entrust her to you. Take care of her.",
    "e": "love",
    "y": 2025,
    "likes": 89
  },
  {
    "id": "3",
    "a": "A voice from Ukraine",
    "c": "Ukraine",
    "f": "🇺🇦",
    "text": "We were crossing a war. I hope you no longer know this.",
    "e": "hope",
    "y": 2025,
    "likes": 134
  },
  {
    "id": "4",
    "a": "A voice from Brazil",
    "c": "Brazil",
    "f": "🇧🇷",
    "text": "The forest I loved as a child is disappearing. I hope you kept it.",
    "e": "warning",
    "y": 2025,
    "likes": 62
  },
  {
    "id": "5",
    "a": "A voice from Australia",
    "c": "Australia",
    "f": "🇦🇺",
    "text": "The oceans were rising slowly. How are they where you are?",
    "e": "wisdom",
    "y": 2025,
    "likes": 31
  },
  {
    "id": "6",
    "a": "A voice from Nigeria",
    "c": "Nigeria",
    "f": "🇳🇬",
    "text": "I am young, scared and hopeful. Both at once. You understand?",
    "e": "hope",
    "y": 2025,
    "likes": 78
  }
];

export const demoCountryCodes:Record<string,string>={Senegal:'SN',Japan:'JP',Ukraine:'UA',Brazil:'BR',Australia:'AU',Nigeria:'NG'};
export function getDemoHumanity(lang:LangCode):HumanityMessage[]{
  const names=new Intl.DisplayNames([lang],{type:'region'});
  return humanityDemoData.map(base=>({...base,a:names.of(demoCountryCodes[base.c])??base.c,text:t('demoVoice'+base.id,lang)}));
}

export function getChallenges(): Challenge[] {
  return [
    { id: '1', q: 'What is happiness to you?', ans: [{ a: 'Marie', y: 2024, text: 'Happiness is a quiet Sunday morning with no plan.' }] },
    { id: '2', q: 'What advice would you give your younger self?', ans: [{ a: 'Robert', y: 2024, text: 'Stop waiting. Everything you want is waiting for you to be brave.' }] },
    { id: '3', q: 'Your era in 3 words?', ans: [{ a: 'Sophie', y: 2024, text: 'Anxious. Connected. Searching.' }] },
    { id: '4', q: 'What do you hope for your descendants?', ans: [{ a: 'Jean', y: 2024, text: 'That kindness is unremarkable because it is ordinary.' }] },
    { id: '5', q: 'What was your greatest fear?', ans: [] },
  ];
}

// Translate only exact built-in questions and untouched example answers.
// The original stored answers and custom questions remain unmodified.
export function localizeChallenge(challenge:Challenge,lang:LangCode):Challenge {
  if(lang==='en')return challenge;
  const builtIn=getChallenges().find(item=>item.id===challenge.id&&item.q===challenge.q);
  if(!builtIn)return challenge;
  const sample=builtIn.ans[0];
  return {...challenge,q:t('demoQuestion'+builtIn.id,lang),ans:challenge.ans.map(answer=>
    sample&&answer.a===sample.a&&answer.y===sample.y&&answer.text===sample.text
      ? {...answer,text:t('demoAnswer'+builtIn.id,lang)}:answer)};
}
