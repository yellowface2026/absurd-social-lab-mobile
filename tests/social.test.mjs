import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createSocialRepository } from '../src/services/social.ts';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const date = '2026-12-23T12:34:56.123456+00:00';
const base = { created_at: date, updated_at: date, visibility: 'community' };
const author = { ...base, id: id(1), display_name: 'Tea', introduction: null, attributes: null, portrait_path: null };
const post = (n, parent = 1) => ({
  ...base, id: id(n), character_id: id(parent), content: 'Dispatch', mood: null,
});

function fixture(...responses) {
  const calls = [];
  const lifetime = new AbortController();
  const client = createClient('https://fixture.invalid', 'sb_publishable_fixture', {
    accessToken: async () => 'fixture',
    db: { retry: false },
    global: {
      async fetch(url, init) {
        const { pathname, searchParams } = new URL(url);
        const headers = new Headers(init.headers);
        calls.push({
          pathname, params: searchParams, body: init.body && JSON.parse(init.body),
          schema: headers.get(init.method === 'GET' ? 'Accept-Profile' : 'Content-Profile'),
        });
        const response = responses.shift();
        return typeof response === 'function' ? response(lifetime) : Response.json(response);
      },
    },
  });
  return { repo: createSocialRepository(client, lifetime.signal), calls, lifetime };
}

test('private creation uses explicit fields, no local IDs, account fields or publication', async () => {
  const { repo, calls } = fixture([{ ...author, visibility: 'private' }], [{ ...post(2), visibility: 'private' }]);
  await repo.createCharacter({ display_name: ' Tea ' });
  await repo.createDispatch(id(1), { content: 'Dispatch' });
  assert.deepEqual(calls.map(c => c.body), [
    { display_name: 'Tea' }, { character_id: id(1), content: 'Dispatch' },
  ]);
  for (const call of calls) {
    assert.equal(call.schema, 'asl_social');
    assert.doesNotMatch(call.params.get('select'), /owner|\*|email/);
  }
  for (const extra of [{ owner_id: id(9) }, { visibility: 'community' }, { id: 'local' },
    { attributes: { email: 'private' } }, { photo: 'local.jpg' }, { attributes: { tags: [{}] } }]) {
    assert.throws(() => repo.createCharacter({ display_name: 'Tea', ...extra }));
  }
  assert.throws(() => repo.editDispatch(id(2), { character_id: id(9) }));
  assert.throws(() => repo.createDispatch('local-slug', { content: 'Draft' }));
  assert.throws(() => repo.setCharacterVisibility(id(1), 'public'));
  assert.equal(calls.length, 2);
});

test('feed batches unique community authors and preserves microseconds and ID order across ties', async () => {
  const { repo, calls } = fixture([post(5), post(4), post(3, 2), post(2)], [author], [post(2)], [author]);
  const first = await repo.communityFeed(undefined, 3);
  assert.deepEqual(first.items.map(item => item.dispatch.id), [id(5), id(4)]);
  assert.deepEqual(first.next, { created_at: date, id: id(3) });
  assert.equal(calls[0].params.get('order'), 'created_at.desc,id.desc');
  assert.equal(calls[0].params.get('limit'), '4');
  assert.equal(calls[1].params.get('id'), 'in.(' + id(1) + ',' + id(2) + ')');
  const second = await repo.communityFeed(first.next, 3);
  assert.equal(calls[2].params.get('or'), '(created_at.lt.' + date + ',and(created_at.eq.' + date + ',id.lt.' + id(3) + '))');
  assert.equal(second.next, null);
  assert.equal(second.items[0].dispatch.id, id(2));
  for (const call of calls) {
    assert.equal(call.schema, 'asl_social');
    assert.equal(call.params.get('visibility'), 'eq.community');
    assert.doesNotMatch(call.params.get('select'), /owner|\*|\(/);
  }
});

test('hidden parents and private drafts never surface even to their owner', async () => {
  const { repo, calls } = fixture([post(4), post(3)], [{ ...author, visibility: 'private' }],
    [{ ...post(3), visibility: 'private' }]);
  const page = await repo.communityFeed(undefined, 1);
  assert.deepEqual(page.items, []);
  assert.equal(page.next.id, id(4));
  assert.deepEqual(await repo.communityFeed(page.next), { items: [], next: null });
  assert.equal(calls.length, 3);
});

test('invalid cursors and unbounded pages fail before any request', async () => {
  const { repo, calls } = fixture();
  for (const size of [0, -1, 31, 1.5, NaN]) await assert.rejects(repo.communityFeed(undefined, size));
  await assert.rejects(repo.communityFeed({ created_at: date + ',id.gt.1', id: id(1) }));
  await assert.rejects(repo.communityFeed({ created_at: date, id: id(1) + ')' }));
  assert.equal(calls.length, 0);
});

test('aborted account ignores stale data and cannot issue follow-up requests', async () => {
  const { repo, calls } = fixture(lifetime => {
    lifetime.abort();
    return Response.json([post(3)]);
  });
  await assert.rejects(repo.communityFeed(), /Account changed/);
  await assert.rejects(repo.createCharacter({ display_name: 'Stale' }), /Account changed/);
  assert.equal(calls.length, 1);
});

test('unavailable rows, unexpected columns and raw database errors fail closed', async () => {
  const { repo, calls } = fixture([], [{ ...author, owner_id: id(9) }],
    () => Response.json({ message: 'sensitive detail' }, { status: 403 }));
  await assert.rejects(repo.editCharacter(id(1), { introduction: null }), /Record unavailable/);
  await assert.rejects(repo.getCharacter(id(1)), /Invalid social data/);
  await assert.rejects(repo.setCharacterVisibility(id(1), 'community'), { message: 'Social request failed' });
  assert.deepEqual(calls[2].body, { visibility: 'community' });
});

test('fresh install recovers only caller IDs and loads private and community profiles under RLS', async () => {
  const privateRow = { ...author, id: id(2), visibility: 'private' };
  const { repo, calls } = fixture([id(1), id(2)], [privateRow, author], [post(3)]);
  const result = await repo.myCharacters();
  assert.deepEqual(result.map(c => c.id).sort(), [id(1), id(2)]);
  assert.equal(calls[0].pathname, '/rest/v1/rpc/my_character_ids');
  assert.equal(calls[0].schema, 'asl_social');
  assert.deepEqual(calls[0].body, {});
  assert.equal(calls[0].params.size, 0);
  assert.equal(calls[1].params.get('id'), 'in.(' + id(1) + ',' + id(2) + ')');
  assert.doesNotMatch(calls[1].params.get('select'), /owner|email|\*/);
  await repo.characterPosts(id(1));
  assert.equal(calls[2].params.get('character_id'), 'eq.' + id(1));
  assert.equal(calls[2].params.get('order'), 'created_at.desc,id.desc');
});

test('owner lookup fails closed on malformed IDs, wrong rows and account changes', async () => {
  const empty = fixture([]);
  assert.deepEqual(await empty.repo.myCharacters(), []);
  assert.equal(empty.calls.length, 1);
  for (const response of [['slug'], [{ id: id(1), owner_id: id(3) }], null]) {
    const bad = fixture(response);
    await assert.rejects(bad.repo.myCharacters());
    assert.equal(bad.calls.length, 1);
  }
  await assert.rejects(fixture([id(2)], [author]).repo.myCharacters(), /Invalid social data/);
  const stale = fixture(lifetime => {
    lifetime.abort();
    return Response.json([id(1)]);
  });
  await assert.rejects(stale.repo.myCharacters(), /Account changed/);
  assert.equal(stale.calls.length, 1);
});

test('owner lookup batches larger collections without dropping a later page', async () => {
  const ids = Array.from({ length: 51 }, (_, n) => id(n + 1));
  const rows = ids.map(id => ({ ...author, id }));
  const { repo, calls } = fixture(ids, rows.slice(0, 50), rows.slice(50));
  assert.equal((await repo.myCharacters()).length, 51);
  assert.equal(calls[2].params.get('id'), 'in.(' + id(51) + ')');
});

test('cloud preferences restore on the same account only and never touch prior guest or account data', async () => {
  const { cloudPreferences } = await import('../src/services/cloud.ts');
  const values = new Map([['absurd-social-lab/local', 'guest'], ['absurd-social-lab/accounts/test.invalid-' + id(1), 'prior']]);
  const storage = {
    getItem: async key => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
  };
  const open = n => cloudPreferences(storage, 'test.invalid-' + id(n), [{ id: 'sunflower-yellow' }, { id: 'jungle-green' }]);
  const a = open(1);
  assert.throws(() => a.save({}));
  const empty = await a.load();
  const data = { activeId: id(4), themeId: 'jungle-green' };
  await Promise.all([a.save(empty), a.save({ ...data, personas: ['private'] })]);
  assert.deepEqual(await open(1).load(), data);
  assert.deepEqual(await open(2).load(), empty);
  assert.equal(values.get('absurd-social-lab/local'), 'guest');
  assert.equal(values.get('absurd-social-lab/accounts/test.invalid-' + id(1)), 'prior');
  const key = 'absurd-social-lab/cloud/test.invalid-' + id(1);
  assert.deepEqual(JSON.parse(values.get(key)), { version: 2, ...data });
  const legacy = JSON.stringify({ version: 1, ...data, ids: [id(7)] });
  values.set(key, legacy);
  const upgrade = open(1);
  assert.deepEqual(await upgrade.load(), data);
  await upgrade.save(data);
  assert.equal(values.get(key), legacy);
  await upgrade.save({ ...data, activeId: id(5) });
  assert.deepEqual(JSON.parse(values.get(key)), { version: 2, ...data, activeId: id(5) });
  values.set(key, '{"version":3}');
  const bad = open(1);
  await assert.rejects(bad.load());
  assert.throws(() => bad.save(data));
  assert.equal(values.get(key), '{"version":3}');
});

test('cloud editor whitelists text fields, clears optional values and preserves IDs and visibility', async () => {
  const { asPersona, characterFields } = await import('../src/services/cloud.ts');
  assert.deepEqual(characterFields({ name: ' Tea ', tags: 'red, blue', photo: 'old.jpg', email: 'private' }),
    { display_name: 'Tea', attributes: { tags: ['red','blue'] }, introduction: null });
  assert.deepEqual(characterFields({ name: 'Tea', species: ' ', tags: '' }),
    { display_name: 'Tea', attributes: null, introduction: null });
  const result = asPersona(author);
  assert.equal(result.visibility, 'community');
  assert.equal(result.id, author.id);
  assert.equal(result.name, author.display_name);
});

test('private drafts, explicit publication and failure after insert never create a second post', async () => {
  const { saveDispatch } = await import('../src/services/cloud.ts');
  const draft = { ...post(3), visibility: 'private' };
  const privateAuthor = { ...author, visibility: 'private' };
  const { repo, calls } = fixture([draft], [draft], [post(3)], [draft], []);
  await assert.rejects(saveDispatch(repo, privateAuthor, 'X', '', true));
  assert.equal(calls.length, 0);
  assert.equal(await saveDispatch(repo, privateAuthor, ' Private ', '', false), 'private');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body, { character_id: author.id, content: 'Private', mood: null });
  assert.equal(await saveDispatch(repo, author, 'Published', ' curious ', true), 'community');
  assert.equal(calls[1].body.mood, 'curious');
  assert.deepEqual(calls[2].body, { visibility: 'community' });
  assert.equal(await saveDispatch(repo, author, 'Uncertain', '', true), 'check-profile');
  assert.equal(calls.length, 5);
  assert.equal(calls[4].params.get('id'), 'eq.' + draft.id);
});

test('profile pages older private dispatches without changing the owner or feed query', async () => {
  const drafts = Array.from({ length: 31 }, (_, i) => ({ ...post(40 - i), visibility: 'private' }));
  const { repo, calls } = fixture(drafts, drafts.slice(30));
  const first = await repo.characterPosts(id(1));
  assert.equal(first.page.length, 30);
  assert.deepEqual(first.next, { created_at: date, id: id(11) });
  const last = await repo.characterPosts(id(1), first.next);
  assert.equal(last.page[0].id, id(10));
  assert.equal(last.next, null);
  assert.equal(calls[1].params.get('character_id'), 'eq.' + id(1));
  assert.equal(calls[1].params.get('visibility'), null);
});

test('fresh install and community feed restore only character-bound portrait references', async () => {
  const photo = { ...author, portrait_path: author.id + '/' + id(7) + '.jpg' };
  const { repo, calls } = fixture([author.id], [photo], [post(2)], [photo]);
  assert.equal((await repo.myCharacters())[0].portrait_path, photo.portrait_path);
  assert.match(calls[1].params.get('select'), /portrait_path/);
  assert.equal((await repo.communityFeed()).items[0].author.portrait_path, photo.portrait_path);
  for (const portrait_path of [id(8) + '/' + id(7) + '.jpg', 'https://fixture.invalid/photo', 'guest.jpg']) {
    await assert.rejects(fixture([{...author,portrait_path}]).repo.getCharacter(author.id));
    assert.throws(() => repo.editCharacter(author.id, {portrait_path}));
  }
});

test('sharing compares the reviewed photo, withdrawing never requires a current photo', async () => {
  const prior = author.id + '/' + id(7) + '.jpg';
  const { repo, calls } = fixture([], [{...author,portrait_path:prior}], [{...author,visibility:'private'}]);
  await assert.rejects(repo.setCharacterVisibility(author.id,'community'),/unavailable/);
  assert.equal(calls[0].params.get('portrait_path'),'is.null');
  await repo.setCharacterVisibility(author.id,'community',prior);
  assert.equal(calls[1].params.get('portrait_path'),'eq.'+prior);
  await repo.setCharacterVisibility(author.id,'private',prior);
  assert.equal(calls[2].params.has('portrait_path'),false);
});

const counts = { dispatch_id: id(2), likes: 1, replies: 0, liked: true, can_interact: true };
const answer = { id: id(3), dispatch_id: id(2), character_id: id(1), content: 'Hello', created_at: date };

test('like requests use desired state, refresh waits for writes and only public actor IDs are supplied', async () => {
  const { repo, calls } = fixture([counts], [counts], [{ ...counts, liked: false, likes: 0 }]);
  const like = repo.setLike(id(2), id(1), true);
  const refresh = repo.dispatchCounts([id(2)], id(1));
  await assert.rejects(repo.setLike(id(2), id(1), true), /progress/);
  assert.deepEqual(await refresh, [await like]);
  assert.equal((await repo.setLike(id(2), id(1), false)).likes, 0);
  assert.deepEqual(calls.map(c => c.body), [
    { target: id(2), actor: id(1), wanted: true }, { targets: [id(2)], actor: id(1) },
    { target: id(2), actor: id(1), wanted: false },
  ]);
  assert.equal(calls[0].pathname, '/rest/v1/rpc/set_dispatch_like');
  assert.equal(calls[1].pathname, '/rest/v1/rpc/dispatch_counts');
});

test('counts reject unexpected posts, invalid responses, oversized pages and stale accounts', async () => {
  for (const bad of [{ dispatch_id: id(5) }, { likes: -1 }, { replies: 0.1 }, { owner_id: id(4) },
    { can_interact: false }, { liked: 'no' }]) {
    const { repo } = fixture([{ ...counts, ...bad }]);
    await assert.rejects(repo.dispatchCounts([id(2)], id(1)), /Invalid social data/);
  }
  const { repo, calls } = fixture(lifetime => {
    lifetime.abort();
    return Response.json([counts]);
  });
  assert.deepEqual(await repo.dispatchCounts([]), []);
  await assert.rejects(repo.dispatchCounts(Array(31).fill(id(1))));
  await assert.rejects(repo.setLike(id(2), id(1), true), /Account changed/);
  assert.equal(calls.length, 1);
});

test('reply creation trims content and deletion requires an exact returned ID', async () => {
  const { repo, calls } = fixture([answer], [], [{ id: id(3) }]);
  for (const content of ['  ', 'a'.repeat(501)]) await assert.rejects(repo.addReply(id(2), id(1), content));
  assert.deepEqual(await repo.addReply(id(2), id(1), ' Hello '), answer);
  assert.deepEqual(calls[0].body, { dispatch_id: id(2), character_id: id(1), content: 'Hello' });
  await assert.rejects(repo.deleteReply(id(2), id(3)), /unavailable/);
  await repo.deleteReply(id(2), id(3));
  assert.equal(calls[2].params.get('id'), 'eq.' + id(3));
  assert.equal(calls[2].params.get('dispatch_id'), 'eq.' + id(2));
});

test('reply cursor keeps equal timestamps, current portraits and public authors only', async () => {
  const visible = { ...answer, author: { ...author, portrait_path: id(1) + '/' + id(4) + '.jpg' } };
  const last = { ...visible, id: id(4) };
  const { repo, calls } = fixture([visible, last], [last]);
  const page = await repo.replies(id(2), undefined, 1);
  assert.deepEqual(page.items, [visible]);
  assert.deepEqual((await repo.replies(id(2), page.next, 1)).items, [last]);
  assert.equal(calls[0].params.get('order'), 'created_at.asc,id.asc');
  assert.equal(calls[0].params.get('author.visibility'), 'eq.community');
  assert.equal(calls[1].params.get('or'), '(created_at.gt.' + date + ',and(created_at.eq.' + date + ',id.gt.' + id(3) + '))');
  for (const bad of [{ author: { ...author, visibility: 'private' } }, { character_id: id(7) },
    { dispatch_id: id(9) }, { owner_id: id(5) }]) {
    await assert.rejects(fixture([{ ...visible, ...bad }]).repo.replies(id(2)));
  }
  await assert.rejects(repo.replies(id(2), { ...page.next, id: 'bad' }));
  assert.equal(calls.length, 2);
});

test('uncertain network failures do not retry reply writes or forward server details', async () => {
  const { repo, calls } = fixture(() => { throw new Error('sensitive'); },
    () => Response.json({ message: 'sensitive' }, { status: 403 }));
  await assert.rejects(repo.addReply(id(2), id(1), 'Hello'), { message: 'Social request failed' });
  await assert.rejects(repo.deleteReply(id(2), id(3)), { message: 'Social request failed' });
  assert.equal(calls.length, 2);
});
