import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const i18nPath = path.join(root,'src','lib','i18n.ts');
const source = fs.readFileSync(i18nPath,'utf8');
const languages = [...source.match(/export type LangCode = ([^;]+);/)?.[1].matchAll(/'([^']+)'/g)||[]].map(m=>m[1]);
const errors=[];
const filesDir=path.join(root,'src','lib','locales');
const dictionaries=new Map();
for(const lang of languages){
 try{
  const dictionary=JSON.parse(fs.readFileSync(path.join(filesDir,lang+'.json'),'utf8'));
  if(!dictionary||Array.isArray(dictionary)||typeof dictionary!=='object')throw Error('Invalid dictionary');
  if(lang==='en')Object.assign(dictionary,JSON.parse(fs.readFileSync(path.join(root,'src','lib','connectEnglish.json'),'utf8')));
  dictionaries.set(lang,dictionary);
 }catch(e){errors.push(lang+': '+e.message)}
}
const english=dictionaries.get('en')||{};
const entries=new Set(Object.keys(english));
if(languages.length!==14||entries.size<1)errors.push('Unexpected language or translation count');
for(const [language,dictionary] of dictionaries){
 for(const key of entries)if(typeof dictionary[key]!=='string')errors.push(key+': translation missing for '+language);
 for(const key of Object.keys(dictionary))if(!entries.has(key))errors.push(key+': extra translation in '+language);
}
for(const key of entries)if(!english[key])errors.push(key+': empty English fallback');
const aliasesMatch=source.match(/const TRANSLATION_ALIASES[^=]*=\s*(\{[\s\S]*?\});/);
let aliases={};if(aliasesMatch)try{aliases=JSON.parse(aliasesMatch[1])}catch(e){errors.push('Aliases invalid: '+e.message)}
for(const [key,target] of Object.entries(aliases))if(!entries.has(target))errors.push('Alias '+key+' refers to missing '+target);
const files=[];
function walk(dir){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const full=path.join(dir,entry.name);
  if(entry.isDirectory()){if(entry.name!=='ui')walk(full);}
  else if(entry.name.endsWith('.tsx')&&!['AuthTest.tsx','Home.tsx'].includes(entry.name))files.push(full);
 }
}
walk(path.join(root,'src'));
for(const file of files){
 for(const m of fs.readFileSync(file,'utf8').matchAll(/\bt\('([A-Za-z0-9]+)'/g))if(!entries.has(m[1])&&!Object.hasOwn(aliases,m[1]))errors.push(path.relative(root,file)+': key missing '+m[1]);
}
if(errors.length){console.error(errors.join('\n'));process.exit(1)}
console.log(entries.size+' translation keys verified in '+languages.length+' languages; aliases and calls consistent.');
