import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createPortraitService, PortraitError } from '../src/services/cloud-portraits.ts';
import { asPersona, characterFields } from '../src/services/cloud.ts';

const id = '11111111-0000-4000-8000-000000000001';
const character = { id, visibility: 'private', photo: '111-old.jpg', name: 'Tea' };
const path = id + '/22222222-0000-4000-8000-000000000002.jpg';
const next = id + '/22222222-0000-4000-8000-000000000003.jpg';
const jpeg = new Uint8Array([255,216,255,1,255,217]).buffer;

function fixture(...responses) {
  const calls = [];
  const session = new AbortController();
  const client = createClient('https://fixture.invalid','sb_publishable_fixture', {
    accessToken: async () => 'fixture',
    global: { fetch: async (url, init) => {
      const headers = new Headers(init.headers);
      assert.equal(headers.get('Authorization'), 'Bearer fixture');
      calls.push({ url, headers, body: init.body });
      const response = responses.shift();
      return typeof response === 'function' ? response(session) : Response.json(response);
    } },
  });
  return { calls, session, photos: createPortraitService(client,session.signal) };
}

test('photo actions send only explicitly selected JPEG bytes to the verified member function', async () => {
  const { calls, photos } = fixture({path}, {path:next}, {path:null});
  const restored = asPersona({ ...character, display_name: character.name, portrait_path:path });
  assert.equal(restored.cloudPortrait,path);
  assert.equal(restored.photo,undefined);
  assert.deepEqual(characterFields({...character,cloudPortrait:path}), {
    display_name:'Tea',introduction:null,attributes:null,
  });
  assert.equal(calls.length,0);
  assert.equal(await photos.change(character,jpeg),path);
  assert.equal(await photos.change(restored,jpeg),next);
  assert.equal(await photos.change({...restored,cloudPortrait:next},null),undefined);
  for (const {url,headers} of calls) {
    assert.equal(url,'https://fixture.invalid/functions/v1/portrait');
    assert.equal(headers.get('x-character'),id);
    assert.equal(headers.get('x-audience'),'private');
    assert.doesNotMatch(JSON.stringify([...headers]),/111-old|owner_id|email/);
  }
  assert.equal(calls[0].headers.get('Content-Type'),'image/jpeg');
  assert.equal(calls[0].body,jpeg);
  assert.equal(calls[0].headers.get('x-prior'),null);
  assert.equal(calls[1].headers.get('x-prior'),path);
  assert.equal(calls[2].headers.get('x-prior'),next);
  assert.equal(calls[2].headers.get('x-action'),'remove');
  assert.equal(calls[2].body,undefined);
});

test('rejects invalid files, local paths and wrong or stale character references', async () => {
  const { calls, photos } = fixture({path:'https://fixture.invalid'}, {path});
  await assert.rejects(photos.change(character,new ArrayBuffer(2097153)), PortraitError);
  await assert.rejects(photos.change(character,new Uint8Array([0,1,2]).buffer), PortraitError);
  await assert.rejects(photos.change(character,null));
  await assert.rejects(photos.change({...character,id:'guest'},jpeg));
  await assert.rejects(photos.read('111-old.jpg'));
  await assert.rejects(photos.read(path + '?token=forged'));
  await assert.rejects(photos.change({...character,cloudPortrait:next.replace(/^1/,'2')},jpeg));
  assert.equal(calls.length,0);
  await assert.rejects(photos.change(character,jpeg));
  await assert.rejects(photos.change({...character,cloudPortrait:path},jpeg));
});

test('expired sessions and uncertain writes never replay and private error details stay hidden', async () => {
  const { photos, calls } = fixture(
    () => new Response('private details',{status:409}),
    () => new Response('private details',{status:422}),
    () => { throw new Error('private details'); },
    session => { session.abort(); return Response.json({path}); });
  await assert.rejects(photos.change(character,jpeg), /another device/);
  await assert.rejects(photos.change(character,jpeg), /another photo/);
  await assert.rejects(photos.change(character,jpeg), {message:'Portrait request failed'});
  await assert.rejects(photos.change(character,jpeg), /Account changed/);
  await assert.rejects(photos.read(path),/Account changed/);
  assert.equal(calls.length,4);
});
