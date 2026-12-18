import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes('/_lib/') && specifier.endsWith('.js')) specifier = specifier.replace(/js$/, 'ts');
    return next(specifier, context);
  },
});
Object.assign(process.env, { SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'fixture' });
// The production server initializes its payment client on import, even in family-only tests.
process.env.STRIPE_SECRET_KEY = 'offline-placeholder';
const inserts = [];
let modern = false;
let member = true;
let viewer = 'person';
const signedPaths = [];
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'db.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json({id:viewer});
  if (url.pathname === '/rest/v1/family_members') {
    assert.equal(url.searchParams.get('user_id'), 'eq.' + viewer);
    assert.equal(url.searchParams.get('family_id'), 'eq.f');
    return Response.json(member ? [{role:'member'}] : []);
  }
  if (url.pathname === '/storage/v1/object/sign/family-media') {
    const {paths, expiresIn} = JSON.parse(options.body);
    assert.equal(expiresIn, 3600);
    signedPaths.push(...paths);
    return Response.json(paths.map(path => ({path, signedURL: '/object/sign/family-media/' + path})));
  }
  assert.equal(url.pathname, '/rest/v1/family_messages');
  if (options.method === 'GET') {
    const year = new Date().getUTCFullYear();
    assert.equal(url.searchParams.get('family_id'), 'eq.f');
    assert.equal(url.searchParams.get('or'), `(unlock_year.is.null,unlock_year.lte.${year},author_id.eq.${viewer})`);
    return Response.json(inserts.filter(row => row.video_path && (!row.unlock_year ||
      row.unlock_year <= year || row.author_id === viewer)));
  }
  assert.equal(options.method, 'POST');
  const row = JSON.parse(options.body);
  inserts.push(row);
  if (!modern && 'video_path' in row) return Response.json({code:'42703', message:'missing video_path'}, {status:400});
  return Response.json({id:'fixture',created_at:'2026-12-18'}, {status:201});
};
const { default: handler } = await import('../api/family-messages.ts');
async function send(body) {
  const res = { status(n) { this.code = n; return this; }, json() { return this.code; } };
  return handler({method:'POST',headers:{authorization:'Bearer fixture'},body:{familyId:'f', message:'Family album', emotion:'hope', ...body}},res);
}
assert.equal(await send({}),201);
assert.equal(await send({photoPath:'f/person/p.jpg'}),201);
assert.equal(await send({audioPath:'f/person/a.webm'}),201);
assert.equal(inserts.length,3);
assert.ok(inserts.every(row => !('video_path' in row)));
assert.equal(await send({videoPath:'f/person/video-clip.webm'}),201);
assert.equal(inserts.at(-1).audio_path,'f/person/video-clip.webm');
modern = true;
assert.equal(await send({videoPath:'f/person/video-clip.mp4'}),201);
assert.equal(inserts.at(-1).video_path,'f/person/video-clip.mp4');
const before = inserts.length;
assert.equal(await send({photoPath:'other/person/p.jpg'}),400);
member = false;
assert.equal(await send({}),403);
assert.equal(inserts.length,before);
console.log('Family API passed offline: text, photo, audio, both video schemas and membership checks.');

async function inbox(id) {
  viewer = id;
  signedPaths.length = 0;
  const res = { status(n) { this.code = n; return this; }, json(body) { return { code:this.code, ...body }; } };
  return handler({ method:'GET', url:'/?familyId=f', headers:{authorization:'Bearer fixture'} }, res);
}
member = true;
inserts.length = 0;
const year = new Date().getUTCFullYear();
const open = 'f/person/video-open.webm';
const future = 'f/person/video-future.webm';
assert.equal(await send({videoPath:open, unlockYear:year}),201);
assert.equal(await send({videoPath:future, unlockYear:year+1, messageType:'capsule'}),201);
const recipient = await inbox('recipient');
assert.equal(recipient.code, 200);
assert.deepEqual(signedPaths, [open]);
assert.equal(recipient.messages.length, 1);
assert.ok(recipient.messages[0].videoUrl.endsWith(open));
assert.equal(recipient.messages[0].canEdit, false);
const author = await inbox('person');
assert.equal(author.messages.length, 2);
assert.ok(author.messages.every(m => m.canEdit));
assert.deepEqual(signedPaths, [open, future]);
member = false;
assert.equal((await inbox('outsider')).code, 403);
assert.deepEqual(signedPaths, []);
console.log('Offline video API: recipient, author, future capsule and non-member access passed.');
