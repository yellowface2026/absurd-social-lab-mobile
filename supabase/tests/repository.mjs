// Launched only from run-local.sh. Both servers use the fixture's private sockets.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { createSocialRepository } from '../../src/services/social.ts';

const dir = process.env.PGHOST;
assert.match(dir, /^\/tmp\/asl-postgres\.[A-Za-z0-9]{8}$/);
const socketPath = dir + '/rest.sock';
const secret = randomBytes(32).toString('hex');
const server = spawn('postgrest', ['+RTS', '-N1', '-RTS'], {
  env: {
    PATH: process.env.PATH,
    PGRST_DB_URI: 'postgresql://gateway@/postgres?host=' + encodeURIComponent(dir),
    PGRST_DB_SCHEMAS: 'asl_social',
    PGRST_DB_ANON_ROLE: 'anon',
    PGRST_DB_POOL: '2',
    PGRST_SERVER_UNIX_SOCKET: socketPath,
    PGRST_SERVER_UNIX_SOCKET_MODE: '600',
    PGRST_JWT_SECRET: secret,
    PGRST_LOG_LEVEL: 'error',
  },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const exited = once(server, 'exit');

// Bypass HTTP networking completely, including for unexpected paths.
function localFetch(url, options) {
  const { pathname, search } = new URL(url);
  assert.match(pathname, /^\/rest\/v1\/(characters|dispatches|replies|rpc\/(my_character_ids|dispatch_counts|set_dispatch_like))$/);
  return new Promise((resolve, reject) => {
    const req = request({
      socketPath, path: pathname.slice('/rest/v1'.length) + search, method: options.method,
      headers: Object.fromEntries(new Headers(options.headers)), signal: options.signal,
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => resolve(new Response(Buffer.concat(chunks), {
        status: res.statusCode, headers: res.headers,
      })));
    });
    req.on('error', reject);
    req.end(options.body);
  });
}

function tokenFor(sub) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { sub, role: 'authenticated', is_anonymous: false, exp: Math.floor(Date.now()/1000) + 120 };
  const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(claims);
  return payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');
}

function member(sub) {
  const token = tokenFor(sub);
  const client = createClient('https://fixture.invalid', 'sb_publishable_fixture', {
    accessToken: async () => token, global: { fetch: localFetch }, db: { retry: false },
  });
  return createSocialRepository(client, new AbortController().signal);
}

try {
  const a = member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  const b = member('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  for (let attempt = 0; ; attempt++) {
    if (server.exitCode !== null || attempt >= 60) throw new Error('Local REST startup failed');
    try {
      await a.communityFeed();
      break;
    } catch {
      await delay(100);
    }
  }
  const rehearsal = spawnSync('python3', ['-B', 'local_interactions.py'], {
    input: JSON.stringify({ A: tokenFor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
      B: tokenFor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') }),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  assert.equal(rehearsal.status, 0);
  const first = await a.createCharacter({ display_name: 'Tea', attributes: { tags: ['green'] } });
  const second = await a.createCharacter({ display_name: 'Coffee' });
  const other = await b.createCharacter({ display_name: 'Tea' });
  assert.equal(first.visibility, 'private');
  assert.equal(second.attributes, null);
  assert.notEqual(other.id, first.id);
  await assert.rejects(b.getCharacter(first.id), /unavailable/);
  const draft = await a.createDispatch(first.id, { content: 'Draft' });
  assert.equal(draft.visibility, 'private');
  await assert.rejects(a.setDispatchVisibility(draft.id, 'community'), /failed/);
  await a.setCharacterVisibility(first.id, 'community');
  const restored = await a.myCharacters();
  assert.ok(restored.some(c => c.id === first.id));
  assert.ok(restored.some(c => c.id === second.id));
  assert.deepEqual((await b.myCharacters()).map(c => c.id), [other.id]);
  await assert.rejects(b.getDispatch(draft.id), /unavailable/);
  await assert.rejects(b.createDispatch(first.id, { content: 'Forged' }), /failed/);
  await assert.rejects(b.editCharacter(first.id, { display_name: 'Hijacked' }), /unavailable/);
  assert.equal((await a.getCharacter(first.id)).display_name, 'Tea');
  const post = await a.createDispatch(first.id, { content: 'First' });
  await a.editDispatch(post.id, { mood: 'calm' });
  await a.setDispatchVisibility(post.id, 'community');
  await assert.rejects(b.editDispatch(post.id, { content: 'Changed' }), /unavailable/);
  assert.equal((await a.getDispatch(post.id)).content, 'First');
  await a.editCharacter(first.id, { display_name: 'Renamed' });
  const newest = await a.createDispatch(first.id, { content: 'Second' });
  await a.setDispatchVisibility(newest.id, 'community');
  const page = await b.communityFeed(undefined, 1);
  assert.equal(page.items[0].dispatch.id, newest.id);
  assert.equal(page.items[0].author.display_name, 'Renamed');
  assert.ok(page.next);
  const next = await b.communityFeed(page.next, 1);
  assert.deepEqual(next.items.map(item => item.dispatch.id), [post.id]);
  assert.equal(next.next, null);
  assert.equal(next.items[0].dispatch.mood, 'calm');
  assert.deepEqual((await b.characterPosts(first.id)).page.map(p => p.id), [newest.id, post.id]);
  assert.deepEqual((await a.characterPosts(first.id)).page.map(p => p.id), [newest.id, post.id, draft.id]);
  await b.setCharacterVisibility(other.id, 'community');
  const freshA = member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  const recovered = await freshA.myCharacters();
  assert.ok(recovered.some(c => c.id === first.id && c.visibility === 'community'));
  assert.ok(recovered.some(c => c.id === second.id && c.visibility === 'private'));
  assert.ok(!recovered.some(c => c.id === other.id));
  assert.deepEqual((await b.myCharacters()).map(c => c.id), [other.id]);
  const reply = await b.createDispatch(other.id, { content: 'From B' });
  await b.setDispatchVisibility(reply.id, 'community');
  for (const viewer of [a, b]) {
    assert.deepEqual((await viewer.communityFeed()).items.map(item => item.dispatch.id),
      [reply.id, newest.id, post.id]);
  }
  const target = post.id;
  const summary = async (viewer, actor) => (await viewer.dispatchCounts([target], actor))[0];
  const empty = { id: target, likes: 0, replies: 0, liked: false, canInteract: true };
  assert.deepEqual(await summary(a, first.id), empty);
  assert.deepEqual(await summary(a), { ...empty, canInteract: false });
  await assert.rejects(a.setLike(target, second.id, true));
  await assert.rejects(a.addReply(target, second.id, 'Private'));
  await assert.rejects(a.setLike(target, other.id, true));
  await assert.rejects(a.addReply(target, other.id, 'Impersonation'));
  const freshB = member('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
  const results = await Promise.all([b, freshB].map(viewer => viewer.setLike(target, other.id, true)));
  assert.ok(results.every(row => row.liked && row.likes === 1));
  assert.deepEqual(await summary(a, first.id), { ...empty, likes: 1 });
  await assert.rejects(a.setLike(target, other.id, false));
  assert.equal((await a.setLike(target, first.id, true)).likes, 2);
  assert.equal((await summary(freshA, first.id)).liked, true);
  await a.setCharacterVisibility(second.id, 'community');
  assert.equal((await summary(a, second.id)).liked, false);
  assert.equal((await a.setLike(target, second.id, true)).likes, 3);
  assert.equal((await a.setLike(target, first.id, false)).likes, 2);
  assert.equal((await a.setLike(target, second.id, false)).likes, 1);
  const one = await b.addReply(target, other.id, 'First reply');
  const two = await a.addReply(target, first.id, 'Second reply');
  const start = await a.replies(target, undefined, 1);
  assert.equal(start.items[0].id, one.id);
  assert.equal(start.items[0].author.id, other.id);
  const end = await b.replies(target, start.next, 1);
  assert.equal(end.items[0].id, two.id);
  assert.equal(end.next, null);
  await assert.rejects(a.deleteReply(target, one.id));
  assert.equal((await summary(b, other.id)).replies, 2);
  await a.deleteReply(target, two.id);
  await b.setCharacterVisibility(other.id, 'private');
  assert.deepEqual(await summary(a, first.id), empty);
  assert.deepEqual((await a.replies(target)).items, []);
  await b.setCharacterVisibility(other.id, 'community');
  await a.setDispatchVisibility(target, 'private');
  assert.equal(await summary(b, other.id), undefined);
  assert.deepEqual((await b.replies(target)).items, []);
  await assert.rejects(b.addReply(target, other.id, 'Withdrawn'));
  await a.setDispatchVisibility(target, 'community');
  assert.deepEqual(await summary(freshB, other.id), { ...empty, likes: 1, liked: true, replies: 1 });
  await b.deleteReply(target, one.id);
  assert.deepEqual(await b.setLike(target, other.id, false), empty);
  await a.setCharacterVisibility(second.id, 'private');
  console.log('PASS: concurrent clients, switched characters, reply pages, counts and visibility');
  await b.setDispatchVisibility(reply.id, 'private');
  await assert.rejects(a.getDispatch(reply.id), /unavailable/);
  await assert.rejects(a.editDispatch(reply.id, { content: 'Denied' }), /unavailable/);
  assert.equal((await b.getDispatch(reply.id)).content, 'From B');
  await a.setCharacterVisibility(first.id, 'private');
  await assert.rejects(b.getDispatch(post.id), /unavailable/);
  assert.deepEqual((await b.communityFeed()).items, []);
  assert.deepEqual((await a.communityFeed()).items, []);
  assert.equal((await b.getCharacter(other.id)).display_name, 'Tea');
  console.log('PASS: repository via PostgREST, two synthetic members, RLS, edits, feed and revocation');
} finally {
  if (server.exitCode === null) server.kill();
  await exited;
}
