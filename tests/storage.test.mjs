import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore, CorruptData, UnsupportedVersion } from '../src/services/storage.ts';

const themes = ['sunflower-yellow', 'black-and-white', 'jungle-green'].map(id => ({ id }));
const alice = { id: 'alice', name: 'Alice', species: 'Bird', tags: ['noisy'], description: 'Hi' };
const dispatch = { id: '1', personaId: 'alice', content: 'Dispatch', createdAt: '2026-01-01T10:00:00Z', moodTag: 'Sleepy' };
const snapshot = {
  version: 1, personas: [alice, { id: 'bob', name: 'Bob' }], statuses: [dispatch],
  preferences: { activeId: 'bob', themeId: 'jungle-green' },
};

function fixture(raw) {
  const values = new Map();
  if (raw !== undefined) values.set('absurd-social-lab/local', raw);
  const storage = {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
  };
  const open = () => createLocalStore(storage, themes, themes[0].id);
  return { values, storage, open, store: open() };
}

test('first launch reads only, and writes cannot race restoration', async () => {
  const { values, store } = fixture();
  const restoring = store.load();
  await assert.rejects(store.save({}));
  const state = await restoring;
  assert.equal(values.size, 0);
  assert.deepEqual(state, { personas: [], statuses: [], preferences: { activeId: '', themeId: 'sunflower-yellow' } });
});

test('restores legacy personas, active author, moods, and all themes across restarts', async () => {
  const { store, open, values } = fixture(JSON.stringify(snapshot));
  const data = await store.load();
  assert.equal(data.personas[0].description, 'Hi');
  assert.deepEqual(data.personas[1].tags, []);
  assert.equal(data.statuses[0].moodTag, 'Sleepy');
  assert.deepEqual(data.preferences, snapshot.preferences);
  assert.equal(values.size, 1);
  for (const { id } of themes) {
    data.preferences.themeId = id;
    await store.save(data);
    assert.deepEqual(await open().load(), data);
  }
});

test('deduplicates IDs, repairs stale preferences and ignores unrelated private fields', async () => {
  const { store } = fixture(JSON.stringify({ ...snapshot,
    personas: [{ ...alice, email: 'private', password: 'private' }, alice],
    statuses: [dispatch, dispatch], preferences: { activeId: 'gone', themeId: 'gone' },
  }));
  const state = await store.load();
  assert.equal(state.personas.length, 1);
  assert.equal(state.statuses.length, 1);
  assert.equal(JSON.stringify(state).includes('private'), false);
  assert.deepEqual(state.preferences, { activeId: 'alice', themeId: 'sunflower-yellow' });
});

test('bad records and malformed JSON remain intact until explicit backed-up recovery', async () => {
  for (const raw of ['{', '', 'null', '{}', JSON.stringify({ ...snapshot, personas: [] })]) {
    const { values, store } = fixture(raw);
    await assert.rejects(store.load(), CorruptData);
    await assert.rejects(store.save({}));
    assert.deepEqual([...values.values()], [raw]);
    assert.deepEqual((await store.recover()).personas, []);
    assert.ok([...values.values()].includes(raw));
  }
});

test('unsupported versions and failed reads never trigger a reset', async () => {
  const raw = JSON.stringify({ ...snapshot, version: 99 });
  const { values, store, storage } = fixture(raw);
  await assert.rejects(store.load(), UnsupportedVersion);
  await assert.rejects(store.recover(), UnsupportedVersion);
  storage.getItem = async () => { throw new Error('IO'); };
  await assert.rejects(store.load(), /IO/);
  assert.deepEqual([...values.values()], [raw]);
});

test('a failed write does not block the next save, and writes are serialized', async () => {
  const { store, storage, open } = fixture(JSON.stringify(snapshot));
  const state = await store.load();
  const write = storage.setItem;
  let calls = 0;
  let release;
  storage.setItem = async (...args) => {
    if (++calls === 1) {
      await new Promise(resolve => { release = resolve; });
      throw new Error('IO');
    }
    await write(...args);
  };
  const first = store.save(state);
  const latest = store.save({ ...state, statuses: [] });
  await Promise.resolve();
  assert.equal(calls, 1);
  release();
  await assert.rejects(first, /IO/);
  await latest;
  assert.deepEqual((await open().load()).statuses, []);
});

test('migration keeps author links, approximates missing dates once and normalizes optional fields', async () => {
  const { store, open, values } = fixture(JSON.stringify(snapshot));
  const data = await store.load();
  assert.equal(data.personas[0].createdAt, dispatch.createdAt);
  assert.ok(data.personas[0].estimatedDate);
  assert.equal(data.statuses[0].personaId, data.personas[0].id);
  assert.equal(data.personas[1].mission, '');
  assert.equal(JSON.parse([...values.values()][0]).version, 2);
  assert.deepEqual(await open().load(), data);
});

test('only managed photo filenames are restored, never URLs, paths, or inline data', async () => {
  for (const photo of ['file:///cache/c.jpg', '../123-a.jpg', 'data:image/png;base64,abc', 'https://example.org/a']) {
    const { store } = fixture(JSON.stringify({ ...snapshot, personas: [{ ...alice, photo }] }));
    assert.equal((await store.load()).personas[0].photo, undefined);
  }
});

test('photo replacements and removals clean up only after a successful save', async () => {
  const { storage, open } = fixture(JSON.stringify({ ...snapshot, personas: [{ ...alice, photo: '123-a.jpg' }] }));
  const discarded = [];
  const store = createLocalStore(storage, themes, themes[0].id, async name => discarded.push(name));
  const data = await store.load();
  const write = storage.setItem;
  storage.setItem = async () => { throw new Error('IO'); };
  data.personas[0].photo = '456-b.jpg';
  await assert.rejects(store.save(data));
  assert.deepEqual(discarded, []);
  assert.equal((await open().load()).personas[0].photo, '123-a.jpg');
  storage.setItem = write;
  await store.save(data);
  assert.deepEqual(discarded, ['123-a.jpg']);
  assert.equal((await open().load()).personas[0].photo, '456-b.jpg');
  delete data.personas[0].photo;
  await store.save(data);
  assert.deepEqual(discarded, ['123-a.jpg', '456-b.jpg']);
  assert.equal((await open().load()).personas[0].photo, undefined);
});

test('failed backup and migration preserve the original bytes and keep saving disabled', async () => {
  for (const raw of ['{', JSON.stringify(snapshot)]) {
    const { values, storage, store } = fixture(raw);
    storage.setItem = async () => { throw new Error('No space'); };
    await assert.rejects(raw === '{' ? store.recover() : store.load(), /No space/);
    await assert.rejects(store.save({}), /not been restored/);
    assert.deepEqual([...values.values()], [raw]);
  }
});

test('a failed reread prevents stale state from being saved over an unreadable snapshot', async () => {
  const { storage, store } = fixture(JSON.stringify(snapshot));
  const original = await store.load();
  storage.getItem = async () => { throw new Error('IO'); };
  await assert.rejects(store.load(), /IO/);
  await assert.rejects(store.save(original), /not been restored/);
});
