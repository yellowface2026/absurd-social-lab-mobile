import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createSocialRepository } from '../src/services/social.ts';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const date = '2026-12-23T12:34:56.123456+00:00';
const base = { created_at: date, updated_at: date, visibility: 'community' };
const author = { ...base, id: id(1), display_name: 'Tea', introduction: null, attributes: null };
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
    assert.doesNotMatch(call.params.get('select'), /owner|\*|email|portrait/);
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
