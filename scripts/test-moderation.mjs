import assert from 'node:assert/strict';
import test from 'node:test';
import { isBanned } from '../src/lib/messageFilter.mjs';
import { moderateText } from '../api/_lib/moderation.ts';

test('ordinary words in family messages can be published', () => {
  for (const message of [
    'Mon grand-père jouait du violon !',
    'J’ai hâte de te revoir.',
    'J’ai hâte de te revoir.'.normalize('NFD'),
    'Des VIOLETTES et un ruban violet.',
    'Le violoncelle de ma sœur et les violonistes du quartier.',
    'Whatever happens, keep practicing your violin skills!',
    'She picked grapes near the château.',
    'O violão do meu avô.',
    'Des violettes, un violon, encore des violettes.',
  ]) {
    assert.deepEqual(moderateText(message), { allowed: true, action: 'publish' }, message);
    assert.equal(isBanned(message), false, message);
  }
});

test('both forms retain their previous vocabulary outside complete benign words', () => {
  for (const message of ['KILL', 'hate whatever', 'skills murder', 'racist', 'fuck', 'shit', 'bitch', 'terrorist']) {
    assert.equal(isBanned(message), true, message);
  }
});

test('direct, disguised and embedded terms are still rejected', () => {
  for (const message of [
    'viol', 'v.i.o.l', 'V1_0_L', 'violences', 'violeur', 'violer', 'viols',
    'kill', 'k i l l', 'k_1.l-l', 'k\u200bi\u200bll', 'killthem', 'killer',
    'hate', 'H.A.T.E', 'h4t3', 'r.a.p.e', 'r4p3', 'rapes', 'p0rn', 'n a z i',
    'm.u.r.d.e.r', 't3rr0r1st', 'suicide', 'white power',
    'violon k.i.l.l', 'hate whatever', 'skills, viol, violettes',
    'violonkill', 'skills_rape', 'violon-kill',
  ]) {
    const result = moderateText(message);
    assert.equal(result.allowed, false, message);
    assert.equal(result.action, 'reject', message);
  }
});

test('exemptions keep empty and suspicious verdicts intact', () => {
  assert.deepEqual(moderateText('   '), { allowed: false, action: 'reject', reason: 'empty' });
  for (const message of ['mort aux violettes', 'whatever, go back to your country']) {
    assert.deepEqual(moderateText(message), {
      allowed: false, action: 'review', reason: 'suspicious-content',
    }, message);
  }
});
