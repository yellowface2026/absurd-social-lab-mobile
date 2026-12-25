// Launched only from run-local.sh. Both servers use the fixture's private sockets.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
  assert.match(pathname, /^\/rest\/v1\/(characters|dispatches|rpc\/my_character_ids)$/);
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

function member(sub) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { sub, role: 'authenticated', is_anonymous: false, exp: Math.floor(Date.now()/1000) + 120 };
  const payload = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode(claims);
  const token = payload + '.' + createHmac('sha256', secret).update(payload).digest('base64url');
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
