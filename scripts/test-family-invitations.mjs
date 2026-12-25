import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes('/_lib/') && specifier.endsWith('.js')) specifier = specifier.replace(/js$/, 'ts');
    return next(specifier, context);
  },
});
Object.assign(process.env, {
  APP_URL:'https://app.invalid', SUPABASE_URL:'https://db.invalid',
  SUPABASE_ANON_KEY:'anon', SUPABASE_SERVICE_ROLE_KEY:'fixture',
});
const { default: handler } = await import('../api/families.ts');
let role = 'member', confirmed = false, saved, received;
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.origin,'https://db.invalid');
  switch (url.pathname) {
    case '/auth/v1/user':
      return Response.json({ id:'viewer', email:'QA@example.invalid', email_confirmed_at:confirmed ? '2026-01-01' : null });
    case '/rest/v1/family_members':
      assert.equal(url.searchParams.get('user_id'),'eq.viewer');
      assert.equal(url.searchParams.get('family_id'),'eq.family');
      return Response.json([{role}]);
    case '/rest/v1/family_invitations':
      assert.equal(options.method,'POST');
      saved = JSON.parse(options.body);
      return new Response(null,{status:201});
    case '/rest/v1/rpc/accept_family_invitation':
      received = JSON.parse(options.body);
      return Response.json(received.p_verified_email ? 'family' : null);
    default: throw Error('Unexpected fixture request');
  }
};
async function post(body,expected,authenticated=true) {
  const headers = new Headers();
  return handler({method:'POST',body,headers:authenticated?{authorization:'Bearer fixture'}:{}},{
    setHeader(k,v){headers.set(k,v);},
    status(code){this.code=code;return this;},
    json(result){
      assert.equal(headers.get('cache-control'),'private, no-store');
      assert.equal(this.code,expected);
      return result;
    },
  });
}
const invite = {action:'invite',familyId:'family',role:'admin',email:'QA@example.invalid'};
await post(invite,401,false);
await post(invite,403);
role='owner';
await post({...invite,email:''},400);
await post({...invite,email:'bad'},400);
assert.equal(saved,undefined);
const url = new URL((await post(invite,201)).inviteUrl);
assert.equal(url.search,'');
const token = new URLSearchParams(url.hash.slice(1)).get('familyInvite');
assert.match(token,/^[A-Za-z0-9_-]{43}$/);
assert.equal(saved.token_hash,createHash('sha256').update(token).digest('hex'));
assert.ok(!JSON.stringify(saved).includes(token));
await post({action:'accept',token:'short'},400);
assert.equal(received,undefined);
await post({action:'accept',token},410);
assert.equal(received.p_verified_email,null);
confirmed=true;
assert.equal((await post({action:'accept',token},200)).familyId,'family');
assert.deepEqual(received,{p_hash:saved.token_hash,p_user:'viewer',p_verified_email:'qa@example.invalid'});
console.log('Invitations: permission, address, private link, hash and verified identity passed.');
