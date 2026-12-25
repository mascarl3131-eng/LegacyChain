import assert from 'node:assert/strict';
import {parseOrigins} from '../src/lib/originImport.ts';
assert.deepEqual(parseOrigins('France,62.5\nJapan,37.5',false),[{c:'France',p:62.5},{c:'Japan',p:37.5}]);
assert.deepEqual(parseOrigins('[{"region":"West Africa","percent":45},{"country":"Australia","percentage":55}]',true),[{c:'Australia',p:55},{c:'West Africa',p:45}]);
for(const [input,json,reason] of [
 ['France,120',false,'dnaInvalidOrigins'], ['[{"region":"France","percent":120}]',true,'dnaInvalidOrigins'],
 ['France,60\nJapan,60',false,'dnaInvalidOrigins'],['France,60\nfrance,40',false,'dnaInvalidOrigins'],
 ['rs12345\t1\t12345\tAA\nFrance,100',false,'dnaRawUnsupported'],['rs12345,1,12345,AA',false,'dnaRawUnsupported'],
 ['France,70\nJapan,garbage',false,'dnaInvalidOrigins'],['[{"region":"France","percent":-5}]',true,'dnaInvalidOrigins']
])assert.throws(()=>parseOrigins(input,json),new RegExp(reason));
console.log('Origin importer: valid decimals, regional names, invalid and duplicate rows, excess totals and raw genotype rejection passed.');


import {parseReportedMatches} from '../src/lib/connectImport.ts';
assert.deepEqual(parseReportedMatches('provider,cm,segments,relationship\nAncestryDNA,173.45,8,Possible cousin',false),[{provider:'AncestryDNA',cm:173.45,segments:8,relationship:'Possible cousin'}]);
assert.throws(()=>parseReportedMatches('provider,cm,segments,relationship,name\nAncestryDNA,100,5,Cousin,Private',false));
assert.throws(()=>parseReportedMatches('[{"provider":"AncestryDNA","cm":100,"relationship":"Cousin","name":"Private"}]',true));
assert.throws(()=>parseReportedMatches('provider,cm,segments,relationship\nAncestryDNA,8000,8,Possible cousin',false));
console.log('Reported matches: explicit template, numeric ranges and rejection of identity columns passed.');
