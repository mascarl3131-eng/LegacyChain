import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier,context,next) {
    return next(specifier.replace('/_lib/server.js','/_lib/server.ts'),context);
  },
});
Object.assign(process.env, {
  SUPABASE_URL:'https://db.invalid', SUPABASE_ANON_KEY:'anon', SUPABASE_SERVICE_ROLE_KEY:'fixture',
});
const {default: report} = await import('../api/bug-reports.ts');
const inserts = [];
let unavailable = false;
globalThis.fetch = async (input,options) => {
  const url = new URL(input);
  assert.equal(url.origin,'https://db.invalid');
  if (url.pathname==='/auth/v1/user') return Response.json({id:'reporter',email:'private@example.invalid'});
  assert.equal(url.pathname,'/rest/v1/bug_reports');
  assert.equal(options.method,'POST');
  if (unavailable) return Response.json({message:'Internal error details'},{status:500});
  inserts.push(JSON.parse(options.body));
  return new Response(null,{status:201});
};
async function submit(contactEmail,expected,loggedIn=true){
  const headers = new Headers();
  await report({method:'POST',headers:loggedIn ? {authorization:'Bearer fixture'} : {},
    body:{description:'A test of optional contact details',contactEmail}},{
    status(code){this.code=code;return this;},
    setHeader(k,v){headers.set(k,v);},
    json(body){
      assert.equal(headers.get('Cache-Control'),'private, no-store');
      assert.equal(this.code,expected);
      if (expected===201) {
        assert.match(body.reference,/^[a-f0-9-]{36}$/);
        assert.equal(body.reference,inserts.at(-1).id);
        assert.deepEqual(Object.keys(body).sort(),['ok','reference']);
      }
      assert.ok(!JSON.stringify(body).includes('Internal error details'));
    },
  });
}
await submit('',201);
await submit('contact@example.invalid',201);
await submit(undefined,201,false);
await submit('invalid',400);
await submit('x'.repeat(255)+'@example.invalid',400);
unavailable=true;
await submit('',500);
assert.deepEqual(inserts.map(row=>[row.reporter_id,row.contact_email]),[
  ['reporter',null],['reporter','contact@example.invalid'],[null,null],
]);
console.log('Report API: explicit contact only, account association, validation and private errors passed.');
assert.equal(new Set(inserts.map(row=>row.id)).size,3);
