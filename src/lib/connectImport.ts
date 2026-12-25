export const MATCH_PROVIDERS=['AncestryDNA','23andMe','MyHeritage','FamilyTreeDNA','Other'] as const;
export type ReportedMatch={provider:string;cm:number;segments:number|null;relationship:string};
// Only the app's documented, de-identified interchange format is supported.
// User must independently select the correct result and invite its intended person.
export function parseReportedMatches(text:string,json:boolean):ReportedMatch[]{
  let values:unknown;
  if(json){try{values=JSON.parse(text);}catch{throw new Error('invalid');}}
  else{
    const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(l=>l.trim());
    if(lines.shift()?.trim().toLowerCase()!=='provider,cm,segments,relationship')throw new Error('invalid');
    values=lines.map(line=>{
      const fields=line.split(',');
      if(fields.length!==4)throw new Error('invalid');
      return {provider:fields[0],cm:fields[1],segments:fields[2],relationship:fields[3]};
    });
  }
  const rows=Array.isArray(values)?values:[values];
  if(!rows.length||rows.length>100)throw new Error('invalid');
  return rows.map(value=>{
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('invalid');
    const obj=value as Record<string,unknown>;
    if(Object.keys(obj).some(k=>!['provider','cm','segments','relationship'].includes(k)))throw new Error('invalid');
    const provider=typeof obj.provider==='string'?obj.provider.trim():'';
    const relationship=typeof obj.relationship==='string'?obj.relationship.trim():'';
    const cm=typeof obj.cm==='string'||typeof obj.cm==='number'?Number(obj.cm):NaN;
    const segments=obj.segments===undefined||obj.segments===null||obj.segments===''?null:(typeof obj.segments==='number'||typeof obj.segments==='string'?Number(obj.segments):NaN);
    if(!MATCH_PROVIDERS.some(v=>v===provider)||!relationship||relationship.length>100||/[\x00-\x1f]/.test(relationship)||!Number.isFinite(cm)||cm<=0||cm>7500||(segments!==null&&(!Number.isInteger(segments)||segments<1||segments>1000)))throw new Error('invalid');
    return {provider,cm,segments,relationship};
  });
}
