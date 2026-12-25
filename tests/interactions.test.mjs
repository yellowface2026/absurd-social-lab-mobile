import assert from 'node:assert/strict';
import test from 'node:test';

import { communityActor, createHeart } from '../src/logic/interactions.ts';

const row = { id: 'dispatch', likes: 4, liked: false, replies: 2, canInteract: true };

test('hearts update immediately, ignore repeated taps, and reconcile with the server', async () => {
  const result = Promise.withResolvers();
  const calls = [];
  const heart = createHeart({ setLike(...args) { calls.push(args); return result.promise; } }, row, 'A');
  const snapshots = [];
  const unsubscribe = heart.subscribe(() => snapshots.push(heart.read()));
  const request = heart.toggle();
  assert.deepEqual(heart.read(), { ...row, likes: 5, liked: true, pending: true, failed: false });
  await heart.toggle();
  assert.deepEqual(calls, [['dispatch', 'A', true]]);
  result.resolve({ ...row, likes: 6, liked: true, replies: 3 });
  await request;
  unsubscribe();
  assert.deepEqual(heart.read(), { ...row, likes: 6, liked: true, replies: 3, pending: false, failed: false });
  assert.equal(snapshots.length, 2);
});

test('network loss rolls both like and unlike back without changing a switched character', async () => {
  for (const liked of [true, false]) {
    const result = Promise.withResolvers();
    const repo = { setLike: () => result.promise };
    const first = createHeart(repo, { ...row, liked }, 'A');
    const request = first.toggle();
    assert.equal(first.read().likes, liked ? 3 : 5);
    const second = createHeart(repo, row, 'B');
    result.reject(new Error('offline'));
    await request;
    assert.deepEqual(first.read(), { ...row, liked, pending: false, failed: true });
    assert.deepEqual(second.read(), { ...row, pending: false, failed: false });
  }
});

test('only a currently shared selection and server eligibility allow interactions', async () => {
  let calls = 0;
  const repo = { setLike() { calls++; } };
  for (const active of [undefined, { id: 'guest' }, { id: 'A', visibility: 'private' }]) {
    assert.equal(communityActor(active), undefined);
    await createHeart(repo, row, communityActor(active)).toggle();
  }
  const actor = communityActor({ id: 'B', visibility: 'community' });
  assert.equal(actor, 'B');
  await createHeart(repo, { ...row, canInteract: false }, actor).toggle();
  assert.equal(calls, 0);
});
