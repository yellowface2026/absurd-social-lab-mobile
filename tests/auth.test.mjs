import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import { accessFor, accountScope, authMessage, readConfig, registrationResult } from '../src/auth/policy.ts';
import { watchSession } from '../src/auth/session.ts';

test('only the independent mobile origin and a publishable key can start Auth', () => {
  const host = 'oqmigiosrpxesyonafgv.supabase.co';
  const url = 'https://' + host;
  const key = 'sb_publishable_' + 'fixture';
  assert.equal(readConfig(), null);
  assert.equal(readConfig(url), null);
  assert.equal(readConfig(url, ' '), null);
  assert.equal(readConfig(url, 'unsupported'), null);
  for (const bad of ['bad', 'http://' + host, url + '/auth', url + '?a=1', 'https://user@' + host,
    'https://dqqrpojcdogfrxcygier.supabase.co', 'https://other.supabase.co', url + '.invalid']) {
    assert.equal(readConfig(bad, key), null);
  }
  assert.deepEqual(readConfig(url + '/', key), { url, project: host, publishableKey: key });
  assert.equal(readConfig(url, key).project, host);
});

test('protected routes only open for the appropriate mode', () => {
  for (const status of ['loading', 'blocked']) {
    assert.deepEqual(accessFor({ status }, true), { lab: false, account: false, auth: false });
  }
  assert.deepEqual(accessFor({ status: 'signedOut' }, false), { lab: false, account: false, auth: true });
  assert.deepEqual(accessFor({ status: 'signedOut' }, true), { lab: true, account: false, auth: true });
  assert.deepEqual(accessFor({ status: 'signedIn' }, false), { lab: true, account: true, auth: false });
});

test('confirmation and session are separate, and errors never echo raw server text', () => {
  assert.equal(registrationResult(false, false), 'pending');
  assert.equal(registrationResult(false, true), 'confirmed');
  assert.equal(registrationResult(true, true), 'session');
  assert.match(authMessage({ code: 'email_not_confirmed' }), /Confirm/);
  assert.doesNotMatch(authMessage(new Error('raw response')), /raw response/);
});

const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
const session = id => ({ user: { id }, access_token: id, expires_at: Math.floor(Date.now()/1000) + 600 });
const verified = id => ({ data: { user: { id, email_confirmed_at: '2026-01-01' } } });

test('identity names include the project and user, with no path traversal', () => {
  assert.notEqual(accountScope('test.invalid', first), accountScope('test.invalid', second));
  assert.notEqual(accountScope('test.invalid', first), accountScope('other.invalid', first));
  assert.throws(() => accountScope('test.invalid', '../guest'));
});

function observe(t, stored, getUser = async id => verified(id)) {
  const states = [];
  let emit;
  const auth = {
    getSession: async () => ({ data: { session: stored } }),
    getUser,
    onAuthStateChange(fn) {
      emit = fn;
      return { data: { subscription: { unsubscribe() { emit = undefined; } } } };
    },
  };
  const watcher = watchSession(auth, state => states.push(state));
  t.after(() => watcher.stop());
  return { latest: () => states.at(-1), emit, states, watcher, auth };
}

test('restoration verifies the identity before unlocking and refresh preserves the account', async t => {
  const { latest, emit, states } = observe(t, session(first));
  assert.equal(latest().status, 'loading');
  await tick();
  assert.equal(latest().account.id, first);
  assert.equal(latest().account.confirmed, true);
  assert.equal('access_token' in latest(), false);
  emit('TOKEN_REFRESHED', session(first));
  await tick();
  assert.equal(states.filter(s => s.status === 'loading').length, 1);
  emit('SIGNED_OUT', null);
  assert.equal(latest().status, 'signedOut');
});

test('unverified, mismatched and expired sessions cannot unlock a collection', async t => {
  for (const user of [async () => verified(second), async () => { throw new Error('offline'); }]) {
    const { latest } = observe(t, session(first), user);
    await tick();
    assert.equal(latest().status, 'blocked');
  }
  const { latest } = observe(t, { ...session(first), expires_at: 1 });
  await tick();
  assert.equal(latest().status, 'blocked');
});

test('logout and new sign-in supersede late session reads and identity checks', async t => {
  let complete;
  const { latest, emit, states } = observe(t, session(first), id => id === first
    ? new Promise(resolve => { complete = resolve; }) : Promise.resolve(verified(id)));
  await tick();
  emit('SIGNED_OUT', null);
  emit('SIGNED_IN', session(second));
  await tick();
  complete(verified(first));
  await tick();
  assert.equal(latest().account.id, second);
  assert.ok(states.every(s => s.account?.id !== first));

  const other = observe(t, session(first));
  other.emit('SIGNED_OUT', null);
  await tick();
  assert.equal(other.latest().status, 'signedOut');
});

test('guest, A and B have independent snapshots, recovery keys and portrait paths', async () => {
  const { collectionPaths, createLocalStore } = await import('../src/services/storage.ts');
  const a = accountScope('test.invalid', first);
  const b = accountScope('test.invalid', second);
  const themes = [{ id: 'sunflower-yellow' }, { id: 'jungle-green' }];
  const values = new Map();
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
  };
  const open = scope => createLocalStore(storage, themes, themes[0].id, undefined, scope);
  const guest = open();
  const data = await guest.load();
  const persona = { id: 'shared', name: 'Guest', photo: '123-photo.jpg' };
  const post = { id: '1', personaId: 'shared', content: 'Local', moodTag: 'Fine', createdAt: '2026-01-01' };
  data.personas = [persona];
  data.statuses = [post];
  data.preferences.activeId = persona.id;
  await guest.save(data);
  const original = values.get('absurd-social-lab/local');
  assert.ok(original);
  const accountA = open(a);
  const blank = await accountA.load();
  assert.equal(blank.personas.length, 0);
  assert.equal(blank.statuses.length, 0);
  const writing = accountA.save({ ...data, personas: [{ ...persona, name: 'A' }],
    preferences: { ...data.preferences, themeId: 'jungle-green' } });
  assert.deepEqual(await open(b).load(), blank);
  await writing;
  const restored = await open(a).load();
  assert.equal(restored.personas[0].name, 'A');
  assert.equal(restored.statuses[0].moodTag, 'Fine');
  assert.equal(restored.preferences.themeId, 'jungle-green');
  values.set(collectionPaths(b).key, '{');
  await open(b).recover();
  assert.ok([...values.keys()].some(key => key.startsWith(collectionPaths(b).key + '/damaged-')));
  assert.deepEqual(await open(a).load(), restored);
  assert.equal(values.get('absurd-social-lab/local'), original);
  assert.equal(collectionPaths('guest').portraits, 'character-portraits');
  assert.equal(new Set(['guest', a, b].map(scope => collectionPaths(scope).portraits)).size, 3);
});

test('resuming after expiry locks the collection until a refreshed identity is verified', async t => {
  const initial = session(first);
  const { latest, watcher, auth } = observe(t, initial);
  await tick();
  assert.equal(latest().status, 'signedIn');
  t.mock.method(Date, 'now', () => (initial.expires_at + 1) * 1000);
  auth.getSession = async () => ({ data: { session: session(first) } });
  watcher.checkExpiry();
  assert.equal(latest().status, 'loading');
  await tick();
  assert.equal(latest().account.id, first);
  t.mock.method(Date, 'now', () => (initial.expires_at + 700) * 1000);
  auth.getSession = async () => ({ data: { session: null }, error: new Error('offline') });
  watcher.checkExpiry();
  await tick();
  assert.equal(latest().status, 'blocked');
  assert.equal(latest().account, undefined);
});

test('social requests use only the last verified token for this exact account', async t => {
  const { watcher, emit } = observe(t, session(first), async () => verified(first));
  assert.throws(() => watcher.tokenFor(first));
  await tick();
  assert.equal(watcher.tokenFor(first), first);
  assert.throws(() => watcher.tokenFor(second));
  emit('TOKEN_REFRESHED', { ...session(first), access_token: 'fresh' });
  assert.equal(watcher.tokenFor(first), first);
  await tick();
  assert.equal(watcher.tokenFor(first), 'fresh');
  emit('SIGNED_IN', session(second));
  assert.throws(() => watcher.tokenFor(first));
  assert.throws(() => watcher.tokenFor(second));
  await tick();
  assert.throws(() => watcher.tokenFor(second));
});
