import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.replace('/_lib/server.js', '/_lib/server.ts'), context);
  },
});
const owner = 'mascarl3131@gmail.com';
delete process.env.SUPPORT_RESEND_API_KEY;
delete process.env.SUPPORT_FROM_EMAIL;
Object.assign(process.env, {
  SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
  ADMIN_EMAILS: owner + ',staff@example.invalid',
});
const id = '11111111-2222-4444-8888-999999999999';
let account = { id: 'operator', email: owner, email_confirmed_at: '2026-01-01' };
let result = [];
let fail = false;
const queries = [];
const mail = [];
let provider = 200;
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  if (url.href === 'https://api.resend.com/emails') {
    mail.push(options);
    if (provider === 0) throw Error('provider secret');
    return Response.json(provider === 200 ? {id:'fixture'} : {error:'provider secret'}, {status:provider});
  }
  assert.equal(url.origin, 'https://db.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json(account);
  queries.push({
    table: url.pathname.split('/').at(-1), method: options.method, query: Object.fromEntries(url.searchParams),
    body: options.body ? JSON.parse(options.body) : undefined,
  });
  if (fail) return Response.json({ message: 'sensitive database content' }, { status: 400 });
  return Response.json(result);
};
const { default: handler } = await import('../api/admin-premium-preview.ts');

async function request(method, expected, body, action = 'support', loggedIn = true) {
  const headers = new Headers();
  const res = {
    setHeader(k, v) { headers.set(k, v); },
    status(code) { this.code = code; return this; },
    json(payload) { this.payload = payload; },
  };
  await handler({
    method, url: '/api/admin-premium-preview?action=' + action, body,
    headers: loggedIn ? { authorization: 'Bearer fixture' } : {}, socket: {},
  }, res);
  assert.equal(res.code, expected, method + ' ' + action);
  if (action !== 'landingStats') assert.equal(headers.get('Cache-Control'), 'private, no-store');
  assert.doesNotMatch(JSON.stringify(res.payload), /sensitive database content|reporter_id|visitor_hash|provider secret|fixture-key/);
  return res.payload;
}

const change = { id, expectedStatus: 'new', status: 'reviewing' };
await request('DELETE', 405);
await request('GET', 401, undefined, 'support', false);
for (const method of ['GET', 'POST', 'PATCH']) {
  account.email = 'staff@example.invalid';
  await request(method, 403, change);
  account.email = owner;
  account.email_confirmed_at = null;
  await request(method, 403, change);
  await request('GET', 403, undefined, 'visitStats');
  account.email_confirmed_at = '2026-01-01';
}
await request('GET', 400, undefined, 'support&status=invalid');
await request('GET', 400, undefined, 'support&page=-1');
await request('POST', 400, { id: 'invalid' });
for (const invalid of [{ id, status: 'new' }, { ...change, id: null }, { ...change, status: 'new' },
  { ...change, status: 'invalid' }, { ...change, expectedStatus: ['new'] }]) {
  await request('PATCH', 400, invalid);
}
assert.equal(queries.length, 0);

const summary = { id, created_at: '2026-01-01', severity: 'high', category: 'login', status: 'new' };
result = Array(16).fill(summary);
const list = await request('GET', 200);
assert.equal(list.reports.length, 15);
assert.equal(list.hasMore, true);
assert.deepEqual(queries.at(-1).query, {
  select: 'id,created_at,category,severity,status', order: 'created_at.asc,id.asc', status: 'eq.new', offset: '0', limit: '16',
});
result = [];
for (const status of ['reviewing', 'resolved', 'closed']) {
  assert.deepEqual(await request('GET', 200, undefined, 'support&status=' + status + '&page=1'), { reports: [], hasMore: false });
  assert.equal(queries.at(-1).query.status, 'eq.' + status);
  assert.equal(queries.at(-1).query.offset, '15');
}
await request('POST', 404, { id });
result = [summary];
assert.deepEqual(await request('POST', 200, { id }), { report: summary });
assert.deepEqual(queries.at(-1).query, { select: 'id,created_at,category,severity,status', id: 'eq.' + id });
for (const address of [null, 'fake@example.invalid?bcc=test', 'bad%0a@example.invalid', 'bad\r\n@example.invalid', 'case+1@example.invalid']) {
  result = [{ description: 'example', language: 'fr', contact_email: address }];
  const detail = await request('POST', 200, { id, expectedStatus: 'new' });
  assert.deepEqual(detail, { description: 'example', language: 'fr', contactEmail: address === 'case+1@example.invalid' ? address : null, replyMode:'disabled' });
  assert.deepEqual(queries.at(-1).query, { select: 'description,contact_email,language', id: 'eq.' + id, status: 'eq.new' });
}
result = [];
await request('POST', 409, { id, expectedStatus: 'new' });
await request('PATCH', 409, change);
result = [{ id }];
assert.deepEqual(await request('PATCH', 200, { ...change, description: 'ignore', reporter_id: 'ignore' }), { ok: true });
assert.deepEqual(queries.at(-1), {
  table: 'bug_reports', method: 'PATCH', query: { id: 'eq.' + id, status: 'eq.new', select: 'id' }, body: { status: 'reviewing' },
});
assert.ok(queries.every(q => q.table === 'bug_reports'));
const send={id,expectedStatus:'reviewing',reply:'Bonjour, ceci est un essai.'};
result=[{contact_email:owner,description:'private report'}];
await request('POST',503,send);
process.env.SUPPORT_RESEND_API_KEY='fixture-key';
process.env.VERCEL_ENV='preview';
assert.equal((await request('POST',200,{id,expectedStatus:'reviewing'})).replyMode,'test');
await request('POST',401,send,'support',false);
account.email='staff@example.invalid';
await request('POST',403,send);
account.email=owner;
account.email_confirmed_at=null;
await request('POST',403,send);
account.email_confirmed_at='2026-01-01';
for(const invalid of [{to:owner},{bcc:owner},{reply:' '},{reply:42},{reply:'x'.repeat(3001)},{expectedStatus:'closed'}]){
  await request('POST',400,{...send,...invalid});
}
await request('PATCH',400,send);
result=[];
await request('POST',409,send);
for(const address of [null,'other@example.invalid','a\r\nbcc:b@example.invalid']){
  result=[{contact_email:address}];
  await request('POST',403,send);
}
assert.equal(mail.length,0);
result=[{contact_email:owner,description:'private report'}];
for(let i=0;i<2;i++)assert.deepEqual(await request('POST',200,send),{ok:true});
assert.deepEqual(queries.at(-1).query,{select:'contact_email',id:'eq.'+id,status:'eq.reviewing'});
assert.deepEqual(JSON.parse(mail[0].body),{to:[owner],from:'LegacyChain Support <onboarding@resend.dev>',
  reply_to:owner,subject:'[Test] LegacyChain · Assistance 11111111',text:send.reply});
assert.equal(mail[0].headers.Authorization,'Bearer fixture-key');
assert.match(mail[0].headers['Idempotency-Key'],/^support-[a-f0-9]{64}$/);
assert.equal(mail[0].headers['Idempotency-Key'],mail[1].headers['Idempotency-Key']);
await request('POST',200,{...send,reply:'Un autre texte.'});
assert.notEqual(mail[0].headers['Idempotency-Key'],mail[2].headers['Idempotency-Key']);
provider=429;
await request('POST',502,send);
provider=0;
await request('POST',504,send);
process.env.VERCEL_ENV='production';
await request('POST',503,send);
assert.equal(mail.length,5);
console.log('Reply API passed offline: verified owner, server-bound recipient, test isolation, stable retry key, private failures.');
fail = true;
for (const method of ['GET', 'POST', 'PATCH']) await request(method, 503, change);
await request('POST', 500, { action: 'trackVisit' }, '');
await request('GET', 500, undefined, 'landingStats');
await request('GET', 500, undefined, 'visitStats');
console.log('Support inbox passed offline: verified owner, filters, pagination, reference, safe contact, conditional writes and private errors.');
