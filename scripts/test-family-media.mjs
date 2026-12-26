import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.includes('/_lib/') || specifier === './server.js') && specifier.endsWith('.js')) specifier = specifier.replace(/js$/, 'ts');
    return next(specifier, context);
  },
});
Object.assign(process.env, { SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'fixture' });
delete process.env.STRIPE_SECRET_KEY;
const inserts = [];
let modern = false;
let member = true;
let viewer = 'person';
const signedPaths = [];
const sibling = '31000000-0000-4000-8000-000000000002';
let tree;
let failRead = false;
function privateResponse() {
  const headers = new Headers();
  return {
    setHeader(name, value) { headers.set(name, value); },
    status(n) { this.code = n; return this; },
    json(body) {
      assert.equal(headers.get('cache-control'), 'private, no-store');
      assert.ok(!JSON.stringify(body).includes('internal DB detail'));
      return { code:this.code, ...body };
    },
  };
}
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'db.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json({id:viewer, email:'private-name@example.invalid'});
  if (url.pathname === '/rest/v1/premium_entitlements') return Response.json([{status:'active'}]);
  if (url.pathname === '/rest/v1/family_members') {
    assert.equal(url.searchParams.get('family_id'), 'eq.f');
    if (url.searchParams.get('select') === 'user_id') {
      assert.ok(member);
      return Response.json([{ user_id:viewer }, { user_id:sibling }]);
    }
    assert.equal(url.searchParams.get('user_id'), 'eq.' + viewer);
    return Response.json(member ? [{role:'member'}] : []);
  }
  if (failRead) return Response.json({message:'internal DB detail'}, {status:400});
  if (url.pathname === '/rest/v1/family_trees') {
    assert.ok(member);
    assert.equal(url.searchParams.get('family_id'), 'eq.f');
    if (options.method === 'GET') return Response.json(tree ? [tree] : []);
    assert.equal(options.method, 'PATCH');
    assert.equal(url.searchParams.get('updated_at'), 'eq.' + tree.updated_at);
    tree = JSON.parse(options.body);
    return Response.json([tree]);
  }
  if (url.pathname === '/storage/v1/object/sign/family-media') {
    const {paths, expiresIn} = JSON.parse(options.body);
    assert.equal(expiresIn, 3600);
    signedPaths.push(...paths);
    return Response.json(paths.map(path => ({path, signedURL: '/object/sign/family-media/' + path})));
  }
  assert.equal(url.pathname, '/rest/v1/family_messages');
  if (options.method === 'PATCH') {
    assert.equal(url.searchParams.get('author_id'), 'eq.' + viewer);
    assert.equal(url.searchParams.get('family_id'), 'eq.f');
    const saved = inserts.find(row => 'eq.' + row.id === url.searchParams.get('id') && row.author_id === viewer && row.family_id === 'f');
    if (!saved) return Response.json([]);
    Object.assign(saved, JSON.parse(options.body));
    return Response.json([saved]);
  }
  if (options.method === 'GET') {
    const year = new Date().getUTCFullYear();
    if (url.searchParams.has('id')) {
      if (url.searchParams.get('select') !== 'family_id') assert.equal(url.searchParams.get('family_id'), 'eq.f');
      assert.equal(url.searchParams.get('author_id'), 'eq.' + viewer);
      return Response.json(inserts.filter(row => 'eq.' + row.id === url.searchParams.get('id') &&
        row.family_id === 'f' && row.author_id === viewer));
    }
    assert.equal(url.searchParams.get('family_id'), 'eq.f');
    assert.equal(url.searchParams.get('or'), `(and(unlock_year.is.null,message_type.neq.capsule),unlock_year.lte.${year},author_id.eq.${viewer})`);
    if (!modern && url.searchParams.get('select').includes('video_path')) {
      return Response.json({code:'42703', message:'missing video_path'}, {status:400});
    }
    return Response.json(inserts.filter(row => row.author_id === viewer ||
      (row.unlock_year === null ? row.message_type !== 'capsule' : row.unlock_year <= year)));
  }
  assert.equal(options.method, 'POST');
  const row = JSON.parse(options.body);
  if (!modern && 'video_path' in row) return Response.json({code:'42703', message:'missing video_path'}, {status:400});
  if (row.id && inserts.some(saved => saved.id === row.id)) return Response.json({ code:'23505' }, { status:409 });
  inserts.push(row);
  return Response.json({id:row.id || 'fixture',created_at:'2026-12-18'}, {status:201});
};
const { default: handler } = await import('../api/family-messages.ts');
const auth = {authorization:'Bearer fixture'};
async function send(body) {
  return (await handler({method:'POST',headers:auth,body:{familyId:'f', message:'Family album', emotion:'hope', ...body}},privateResponse())).code;
}
assert.equal(await send({}),201);
assert.equal(inserts[0].author_name,'Member');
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
  return handler({ method:'GET', url:'/?familyId=f', headers:auth }, privateResponse());
}
member = true;
inserts.length = 0;
const year = new Date().getUTCFullYear();
const open = 'f/person/video-open.webm';
const future = 'f/person/video-future.webm';
assert.equal(await send({videoPath:open, unlockYear:year}),201);
assert.equal(await send({videoPath:future, unlockYear:String(year+1), messageType:'capsule'}),201);
for (const unlockYear of [false, 0, '', 'bad', [year+1], year+0.5, 1899, 2301]) {
  assert.equal(await send({ unlockYear }), 400);
}
for (const unlockYear of [null, year-1, year]) {
  assert.equal(await send({ messageType:'capsule', unlockYear }), 400);
}
assert.equal(await send({ messageType:'birth', adulthoodYear:'bad' }), 400);
assert.equal(inserts.length, 2);
inserts.push({ ...inserts[1], unlock_year:null, video_path:'f/person/video-unconfirmed.webm' });
const recipient = await inbox('recipient');
assert.equal(recipient.code, 200);
assert.deepEqual(signedPaths, [open]);
assert.equal(recipient.messages.length, 1);
assert.ok(recipient.messages[0].videoUrl.endsWith(open));
assert.equal(recipient.messages[0].canEdit, false);
const author = await inbox('person');
assert.equal(author.messages.length, 3);
assert.ok(author.messages.every(m => m.canEdit));
assert.deepEqual(signedPaths, [open, future, 'f/person/video-unconfirmed.webm']);
member = false;
assert.equal((await inbox('outsider')).code, 403);
assert.deepEqual(signedPaths, []);
console.log('Offline video API: recipient, author, future capsule and non-member access passed.');

member = true;
viewer = 'person';
inserts.length = 0;
const requestId = '30000000-0000-4000-8000-000000000001';
const album = {
  requestId, photoPath: `f/person/photo-${requestId}.png`,
  audioPath: `f/person/audio-${requestId}.webm`, videoPath: `f/person/video-${requestId}.webm`,
};
assert.equal(await send({ ...album, requestId: 'invalid' }), 400);
assert.equal(await send({ ...album, audioPath: 'f/other/audio.webm' }), 400);
assert.equal(await send(album), 201);
assert.equal(await send(album), 200);
for (const field of ['photoPath', 'audioPath', 'videoPath']) {
  assert.equal(await send({ ...album, [field]: null }), 409);
}
assert.equal(await send({ ...album, message: 'Changed after submission' }), 409);
assert.equal(inserts.length, 1);
const sharedAlbum = await inbox('recipient');
assert.deepEqual(signedPaths, [album.photoPath, album.audioPath, album.videoPath]);
assert.equal(sharedAlbum.messages.length, 1);
assert.equal(sharedAlbum.messages[0].canEdit, false);
assert.ok(sharedAlbum.messages[0].photo.endsWith(album.photoPath));
assert.ok(sharedAlbum.messages[0].audioUrl.endsWith(album.audioPath));
assert.ok(sharedAlbum.messages[0].videoUrl.endsWith(album.videoPath));
assert.equal(await send({ requestId }), 409);
viewer = 'person';
modern = false;
inserts.length = 0;
assert.equal(await send(album), 400);
assert.equal(inserts.length, 0);
const legacy = { ...album, audioPath: null };
assert.equal(await send(legacy), 201);
assert.equal(await send(legacy), 200);
assert.equal(inserts.length, 1);
assert.equal(inserts[0].audio_path, album.videoPath);
console.log('Media retries preserved a single message, with matching attachments required on both schemas.');

inserts.push({ ...inserts[0], id:'old', message_type:'capsule', unlock_year:null, audio_path:'f/person/video-hidden.webm' });
inserts.push({ ...inserts[0], id:'wrongPath', photo_path:'other/person/photo.jpg', audio_path:'f/other/audio.mp3' });
assert.equal((await inbox('recipient')).messages.length, 2);
assert.deepEqual(signedPaths, [album.photoPath, album.videoPath]);
const edit = async () => (await handler({
  method:'PATCH', headers:auth, body:{ messageId:requestId, message:'Family trip' },
}, privateResponse())).code;
assert.equal(await edit(),404);
viewer = 'person';
member = false;
assert.equal(await edit(),403);
assert.equal(inserts[0].message,'Family album');
member = true;
assert.equal(await edit(),200);
assert.equal(inserts[0].message,'Family trip');
modern = true;
inserts.length = 0;
const capsule = { requestId, messageType:'capsule', unlockYear:year };
assert.equal(await send(capsule),400);
assert.equal(inserts.length,0);
assert.equal(await send({ ...capsule, unlockYear:year+1 }),201);
inserts[0].unlock_year = year; // Retry after crossing into the opening year.
assert.equal(await send(capsule),200);
assert.equal(inserts.length,1);
console.log('Private media, owner-only edits and year-boundary retries passed.');

const { default: treeHandler } = await import('../api/family-tree.ts');
const { default: books } = await import('../api/family-books.ts');
const { default: journey } = await import('../api/family-journey.ts');
const read = (endpoint, headers = auth) => endpoint({ method:'GET', url:'/?familyId=f', headers }, privateResponse());
const save = (endpoint, payload) => endpoint({
  method:'PUT', headers:auth, body:{ familyId:'f', ...payload },
}, privateResponse());
for (const endpoint of [handler, treeHandler, books, journey]) {
  assert.equal((await read(endpoint, {})).code, 401);
  member = false;
  assert.equal((await read(endpoint)).code, 403);
  if (endpoint !== handler) assert.equal((await save(endpoint)).code, 403);
  member = true;
  failRead = true;
  assert.equal((await read(endpoint)).code, 500);
  failRead = false;
}
assert.equal((await save(journey)).code, 400);
assert.equal((await save(journey, { items:Array(241).fill({}) })).code, 400);
assert.equal((await save(books, { data:{}, expectedUpdatedAt:'+275760-09-13T00:00:00.000Z' })).code, 428);
console.log('Family APIs rejected unauthenticated and non-member reads, suppressed caching and masked database errors.');

viewer = '31000000-0000-4000-8000-000000000001';
const former = '31000000-0000-4000-8000-000000000003';
tree = {
  family_id:'f', updated_at:'2026-01-01T00:00:00Z', links:[[1,2]],
  nodes:[{id:1,n:'A',userId:sibling}, {id:2,n:'B',userId:former}, {id:3,n:'C'}],
};
const shown = await read(treeHandler);
assert.equal(shown.code, 200);
assert.equal(shown.nodes[0].userId, sibling);
assert.equal(shown.nodes[1].userId, undefined);
const saveTree = (nodes, expectedUpdatedAt = shown.updatedAt) => save(treeHandler, { nodes, links:shown.links, expectedUpdatedAt });
const [a, b, c] = shown.nodes;
assert.equal((await saveTree([{ ...a, userId:viewer }, b, c])).code, 403);
assert.equal((await saveTree([a, { ...b, userId:sibling }, c])).code, 403);
assert.equal((await saveTree([a, { ...b, userId:viewer }, { ...c, userId:viewer }])).code, 400);
assert.equal((await saveTree([a, b, b])).code, 400);
assert.equal((await saveTree([a, { ...b, userId:viewer }, c])).code, 200);
assert.equal(tree.nodes[1].userId, viewer);
assert.equal((await saveTree([a, b, c])).code, 409);
assert.equal((await saveTree([a, b, c], tree.updated_at)).code, 200);
assert.equal(tree.nodes[1].userId, undefined);
console.log('Tree account links, former members and stale revisions passed.');
