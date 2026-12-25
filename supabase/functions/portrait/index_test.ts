import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { handle } from './handler.ts';

const id = crypto.randomUUID();
const first = id + '/' + crypto.randomUUID() + '.jpg';
const second = id + '/' + crypto.randomUUID() + '.jpg';
const env = {
  get: (name: string) =>
    ({
      SUPABASE_URL: 'https://oqmigiosrpxesyonafgv.supabase.co',
      SUPABASE_PUBLISHABLE_KEYS: '{"default":"sb_publishable_fixture"}',
      SUPABASE_SECRET_KEYS: '{"default":"sb_secret_fixture"}',
    } as Record<string, string>)[name],
};
function photo(width = 4) {
  return new Uint8Array(jpeg.encode({ width, height: 2, data: new Uint8Array(width * 8).fill(100) }).data);
}
function invoke(
  who: string,
  action: string,
  prior = '',
  audience = 'private',
  body?: Uint8Array<ArrayBuffer>,
  mime = 'image/jpeg',
) {
  return handle(
    new Request('https://fixture.invalid', {
      method: 'POST',
      headers: {
        ...(who && { authorization: 'Bearer ' + who }),
        'x-action': action,
        'x-character': id,
        'x-audience': audience,
        ...(prior && { 'x-prior': prior }),
        'content-type': mime,
      },
      body,
    }),
    env,
  );
}

// All outgoing SDK traffic intercepted. This suite runs without network permission.
Deno.test('member checks, JPEG sanitization, revocation, conflict and cleanup with two simulated users', async () => {
  const original = globalThis.fetch;
  let visibility = 'private';
  let path: string | null = null;
  let reserved = first;
  let loseResponse = false;
  const objects = new Map<string, Uint8Array<ArrayBuffer>>();
  const retired: string[] = [];
  let reads = 0;
  let reservations = 0;
  const unexpected: string[] = [];
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const route = new URL(req.url).pathname;
    const who = req.headers.get('authorization');
    if (route === '/auth/v1/user') {
      return Response.json({
        id: who,
        email_confirmed_at: 'confirmed',
        is_anonymous: who === 'Bearer guest',
        role: 'authenticated',
      });
    }
    if (route === '/rest/v1/characters') {
      return Response.json(
        who === 'Bearer A' || visibility === 'community' ? [{ portrait_path: path, visibility }] : [],
      );
    }
    if (route === '/rest/v1/rpc/my_character_ids') return Response.json(who === 'Bearer A' ? [id] : []);
    assert.equal(req.headers.get('apikey'), 'sb_secret_fixture');
    if (route === '/rest/v1/rpc/reserve_portrait') {
      reservations++;
      return Response.json(reserved);
    }
    if (route === '/rest/v1/rpc/change_portrait') {
      const change = await req.json();
      assert.equal(change.prior, path);
      if (path) retired.push(path);
      path = change.replacement;
      return loseResponse ? new Response(null, { status: 500 }) : Response.json(true);
    }
    if (route === '/rest/v1/rpc/retired_portraits') return Response.json(retired);
    if (route === '/rest/v1/rpc/ack_portraits') {
      retired.length = 0;
      return new Response(null, { status: 204 });
    }
    if (route.startsWith('/storage/v1/object/')) {
      const key = route.split('asl-portraits/')[1];
      if (req.method === 'POST') {
        assert.equal(req.headers.get('x-upsert'), 'false');
        assert.equal(req.headers.get('content-type'), 'image/jpeg');
        objects.set(key, new Uint8Array(await req.arrayBuffer()));
        return Response.json({ Key: 'asl-portraits/' + key });
      }
      if (req.method === 'GET') {
        reads++;
        assert.ok(objects.has(key));
        return new Response(objects.get(key));
      }
      if (req.method === 'DELETE') {
        for (const old of (await req.json()).prefixes) objects.delete(old);
        return Response.json([]);
      }
    }
    unexpected.push(route);
    return new Response(null, { status: 500 });
  };
  try {
    assert.equal((await invoke('', 'read', first)).status, 401);
    assert.equal((await invoke('guest', 'upload', '', 'private', photo())).status, 401);
    assert.equal((await invoke('A', 'read', '../bad')).status, 400);
    assert.equal((await invoke('B', 'upload', '', 'private', photo())).status, 404);
    for (
      const invalid of [new Uint8Array(2097153), new Uint8Array([255, 216, 255, 1, 255, 217]), photo(1025)]
    ) {
      assert.equal((await invoke('A', 'upload', '', 'private', invalid)).status, 422);
    }
    assert.equal((await invoke('A', 'upload', '', 'private', photo(), 'image/png')).status, 422);
    assert.equal(reservations, 0);
    const clean = photo();
    const comment = new TextEncoder().encode('private-mark');
    const withComment = new Uint8Array([
      255,
      216,
      255,
      254,
      0,
      comment.length + 2,
      ...comment,
      ...clean.slice(2),
    ]);
    const upload = await invoke('A', 'upload', '', 'private', withComment);
    assert.equal(upload.status, 200);
    assert.deepEqual(await upload.json(), { path: first });
    assert.ok(!new TextDecoder().decode(objects.get(first)).includes('private-mark'));
    assert.equal((await invoke('B', 'read', first)).status, 404);
    assert.equal(reads, 0);
    assert.equal((await invoke('A', 'read', first)).status, 200);
    visibility = 'community';
    const shared = await invoke('B', 'read', first);
    assert.equal(shared.status, 200);
    assert.match(shared.headers.get('cache-control')!, /no-store/);
    assert.equal(jpeg.decode(new Uint8Array(await shared.arrayBuffer())).width, 4);
    assert.equal((await invoke('B', 'remove', first, 'community')).status, 403);
    assert.equal((await invoke('B', 'upload', first, 'community', clean)).status, 403);
    assert.equal((await invoke('A', 'upload', first, 'private', clean)).status, 409);
    assert.equal((await invoke('A', 'remove', second, 'community')).status, 409);
    assert.equal(reservations, 1);
    reserved = second;
    assert.equal((await invoke('A', 'upload', first, 'community', clean)).status, 200);
    assert.deepEqual([...objects.keys()], [second]);
    assert.equal((await invoke('B', 'read', first)).status, 404);
    visibility = 'private';
    assert.equal((await invoke('B', 'read', second)).status, 404);
    assert.equal((await invoke('A', 'remove', second)).status, 200);
    assert.equal(objects.size, 0);
    loseResponse = true;
    reserved = id + '/' + crypto.randomUUID() + '.jpg';
    assert.equal((await invoke('A', 'upload', '', 'private', clean)).status, 503);
    assert.ok(objects.has(reserved));
    assert.deepEqual(unexpected, []);
  } finally {
    globalThis.fetch = original;
  }
});
