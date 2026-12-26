import type { LangCode } from './i18n';

// On-device browser translation. User-generated content never leaves the device here.
type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type TranslationSession = { translate(text: string, options?: { signal?: AbortSignal }): Promise<string>; destroy(): void };
type TranslatorOptions = {
  sourceLanguage: string; targetLanguage: string; signal?: AbortSignal;
  monitor?: (target: EventTarget) => void;
};
type TranslatorAPI = {
  availability(options: Pick<TranslatorOptions,'sourceLanguage'|'targetLanguage'>): Promise<Availability>;
  create(options: TranslatorOptions): Promise<TranslationSession>;
};
type Detection = { detectedLanguage: string; confidence: number };
type DetectorSession = { detect(text: string, opts?: { signal?: AbortSignal }): Promise<Detection[]>; destroy(): void };
type DetectorAPI = {availability(): Promise<Availability>; create(options?: {signal?: AbortSignal}): Promise<DetectorSession>};
const browserAI = () => globalThis as typeof globalThis & { Translator?: TranslatorAPI; LanguageDetector?: DetectorAPI };
const normalize = (language: string) => {
  const code = language.toLowerCase().trim();
  return code === 'zh-hant' || code === 'zh-tw' ? 'zh-Hant' : code.split('-')[0];
};

async function detectSource(text: string, hint: string, signal: AbortSignal) {
  const api=browserAI().LanguageDetector;
  if (!api) return hint;
  let detector: DetectorSession | undefined;
  try {
    // Never trigger a second model download before the user's translator activation.
    if (await api.availability() !== 'available') return hint;
    signal.throwIfAborted();
    detector=await api.create({signal});
    const [best]=await detector.detect(text,{signal});
    return best?.confidence >= .7 && best.detectedLanguage !== 'und' ? normalize(best.detectedLanguage) : hint;
  } catch {
    signal.throwIfAborted();
    return hint;
  } finally { detector?.destroy(); }
}

export async function translateVoiceLocally(text: string, sourceHint: string, target: LangCode, signal: AbortSignal, onProgress: (percent: number) => void): Promise<{text:string;originalLanguage:boolean}> {
  signal.throwIfAborted();
  const sourceLanguage=await detectSource(text, normalize(sourceHint || ''), signal);
  signal.throwIfAborted();
  const targetLanguage=normalize(target);
  const api=browserAI().Translator;
  if (!api) throw new Error('translator-unavailable');
  if (sourceLanguage===targetLanguage) return {text,originalLanguage:true};
  if (!sourceLanguage) throw new Error('source-language-unknown');
  const options={sourceLanguage,targetLanguage};
  if (await api.availability(options)==='unavailable') throw new Error('language-pair-unavailable');
  signal.throwIfAborted();
  let translator: TranslationSession | undefined;
  try {
    translator=await api.create({...options,signal,monitor(target) {
      target.addEventListener('downloadprogress',event=>{
        const loaded=(event as ProgressEvent).loaded;
        if (!signal.aborted && Number.isFinite(loaded)) onProgress(Math.round(Math.max(0,Math.min(1,loaded))*100));
      });
    }});
    const result=await translator.translate(text,{signal});
    signal.throwIfAborted();
    if (!result.trim()) throw new Error('empty-translation');
    return {text:result,originalLanguage:false};
  } finally { translator?.destroy(); }
}
