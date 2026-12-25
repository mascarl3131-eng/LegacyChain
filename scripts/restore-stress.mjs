import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes, createHash } from 'node:crypto';
import { mkdtemp, readFile, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function count(page) {
  return page.evaluate(async () => {
    const read = request => new Promise((resolve,reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const db = await read(indexedDB.open('legacychain-vault'));
    try {
      const keys = await read(db.transaction('records').objectStore('records').getAllKeys());
      return keys.filter(k=>/^legacychain-(media|message-draft|book|mural|origins|challenges|pacte)-\[/.test(k)).length;
    }
    finally { db.close(); }
  });
}

// Pad real fixture recordings to each media limit and fill the remaining
// space with a synthetic mural. Compare the entire decrypted payload on export.
function largeFixture(archive, password, scope) {
  const key = header => pbkdf2Sync(password,header.subarray(8,24),600000,32,'sha256');
  const hash = data => createHash('sha256').update(data).digest('hex');
  function decode(file) {
    const d = createDecipheriv('aes-256-gcm',key(file),file.subarray(24,36));
    d.setAAD(Buffer.from(scope));
    d.setAuthTag(file.subarray(-16));
    return Buffer.concat([d.update(file.subarray(36,-16)),d.final()]);
  }
  const plain = decode(archive);
  let start = 4 + plain.readUInt32BE();
  const meta = JSON.parse(plain.subarray(4,start));
  const media = meta.files.map(file => {
    const padded = Buffer.alloc(15*1024*1024);
    plain.copy(padded,0,start,start+file.size);
    start += file.size;
    file.size = padded.length;
    return padded;
  });
  assert.equal(media.length,3);
  const limit = 64*1024*1024;
  meta.values.mural += 'A'.repeat(limit-56-45*1024*1024-Buffer.byteLength(JSON.stringify(meta)));
  const manifest = Buffer.from(JSON.stringify(meta));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(manifest.length);
  const header = Buffer.concat([archive.subarray(0,8),randomBytes(28)]);
  const c = createCipheriv('aes-256-gcm',key(header),header.subarray(24));
  c.setAAD(Buffer.from(scope));
  const payload = Buffer.concat([length,manifest,...media]);
  const file = Buffer.concat([header,c.update(payload),c.final(),c.getAuthTag()]);
  assert.equal(file.length,limit);
  const expected = hash(payload);
  return { file, verify: result => assert.equal(hash(decode(result)),expected) };
}

export async function stressRestore({phone,iphone,origin,archive,password,scope,prepare,openBackup,
  openEditor,original,checkPhoto,recordingHashes,recordings}) {
  const page = await phone();
  const ctx = page.context();
  const submit = await prepare(page,archive);
  const alert = page.getByTestId('backup-error');
  const stalled = async () => {
    const request = page.waitForRequest('**/api/families');
    await submit.click();
    await request;
  };
  await page.route('**/api/families', () => {});
  await stalled();
  await ctx.setOffline(true);
  await alert.waitFor({timeout:5000});
  assert.equal(await alert.getAttribute('data-code'),'NETWORK');
  assert.equal(await count(page),0);
  await page.unroute('**/api/families');
  await ctx.setOffline(false);
  await page.waitForFunction(()=>!document.querySelector('[data-testid="backup-submit"]').disabled);
  console.log('Offline during membership check: nothing written, retry enabled.');
  await page.route('**/api/families', () => {});
  const start = Date.now();
  await stalled();
  await alert.waitFor({timeout:25000});
  assert.equal(await alert.getAttribute('data-code'),'NETWORK');
  assert.ok(Date.now()-start >= 14500);
  assert.equal(await count(page),0);
  await page.unroute('**/api/families');
  await Promise.all([page.waitForEvent('domcontentloaded'),submit.click()]);
  await openEditor(page,original);
  await checkPhoto(page);
  assert.deepEqual(await recordingHashes(page),recordings);
  const complete = await count(page);
  assert.equal(complete,9);
  await ctx.close();
  console.log('Stalled verification timed out; retry restored all nine records without reselecting the file.');

  const victim = await phone();
  const session = victim.context();
  const cdp = await session.newCDPSession(victim);
  const confirm = await prepare(victim,archive);
  // Hold the real IndexedDB transaction open until the renderer is killed.
  const holdTransaction = async tab => tab.evaluate(()=>{
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function(value,key){
      const request = add.call(this,value,key);
      if(this.name==='records'){
        IDBObjectStore.prototype.add = add;
        request.onsuccess = () => {
          const hold = () => { if (!window.releaseTransaction) this.get('hold').onsuccess = hold; };
          hold();
          console.info('QA: transaction active');
        };
      }
      return request;
    };
  });
  await holdTransaction(victim);
  const active = victim.waitForEvent('console',{predicate:m=>m.text()==='QA: transaction active'});
  await confirm.click();
  await active;
  const crash = victim.waitForEvent('crash');
  void cdp.send('Page.crash').catch(()=>{});
  await crash;
  await victim.close({runBeforeUnload:false});
  const reopen = async () => {
    const next = await session.newPage();
    await next.goto(origin);
    return next;
  };
  const retry = await reopen();
  await openEditor(retry,'');
  assert.equal(await count(retry),0);
  console.log('Renderer crashed during the IndexedDB transaction. No partial import on restart.');
  const again = await prepare(retry,archive);
  await holdTransaction(retry);
  const writing = retry.waitForEvent('console',{predicate:m=>m.text()==='QA: transaction active'});
  await again.click();
  await writing;
  await session.setOffline(true);
  await retry.evaluate(()=>{window.releaseTransaction=true;});
  await retry.getByTestId('backup-restored').waitFor();
  assert.equal(await count(retry),complete);
  const reload = retry.getByRole('button',{name:'Reload',exact:true});
  assert.ok(await reload.isDisabled());
  await session.setOffline(false);
  await Promise.all([retry.waitForEvent('domcontentloaded'),reload.click()]);
  console.log('Offline during final write: committed data confirmed and reload available on reconnect.');
  await retry.close({runBeforeUnload:false});
  const after = await reopen();
  await openEditor(after,original);
  assert.equal(await count(after),complete);
  await checkPhoto(after);
  assert.deepEqual(await recordingHashes(after),recordings);
  await session.close();
  console.log('Clean retry survived immediate closure after commit.');

  const dir = await mkdtemp(join(tmpdir(),'lc-stress-'));
  const path = join(dir,'backup.legacychain');
  try {
    const large = largeFixture(archive,password,scope);
    await writeFile(path,Buffer.concat([large.file,Buffer.alloc(1)]));
    for (const [engine,create] of [['Chromium',phone], ['WebKit',iphone]]) {
      console.log('Checking archive limits on',engine);
      const target = await create();
      target.setDefaultTimeout(60000);
      const go = await prepare(target,path);
      await go.click();
      const error = target.getByTestId('backup-error');
      await error.waitFor();
      assert.equal(await error.getAttribute('data-code'),'SIZE');
      assert.equal(await count(target),0);
      console.log('Rejected 64 MiB + 1 byte before writing.');
      await writeFile(path,large.file);
      await target.getByTestId('backup-file').setInputFiles(path);
      const t = Date.now();
      await Promise.all([target.waitForEvent('domcontentloaded'),go.click()]);
      await openEditor(target,original);
      assert.equal(await count(target),complete);
      console.log('64 MiB restored and reopened in',Date.now()-t,'ms');
      await openBackup(target);
      await target.getByTestId('backup-password').fill(password);
      await target.getByTestId('backup-confirm').fill(password);
      const [download] = await Promise.all([target.waitForEvent('download'),target.getByTestId('backup-submit').click()]);
      large.verify(await readFile(await download.path()));
      await target.context().close();
      console.log('64 MiB re-export matched the entire original payload.');
      if (engine==='Chromium') await writeFile(path,Buffer.concat([large.file,Buffer.alloc(1)]));
    }
  } finally {
    await unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e;});
    await rmdir(dir);
  }
}
