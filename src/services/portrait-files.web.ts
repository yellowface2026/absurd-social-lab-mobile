import { collectionPaths } from './storage';

// Keep the original guest cache path and isolate each account's image URLs.
const bucket = 'absurd-social-lab-portraits';
const path = (scope: string, name: string) => '/' + collectionPaths(scope).portraits + '/' + name;

export async function keepPortrait(scope: string, uri: string, name: string) {
  const bytes = await (await fetch(uri)).blob();
  const cache = await caches.open(bucket);
  await cache.put(path(scope, name), new Response(bytes));
}

export async function openPortrait(scope: string, name: string) {
  const cache = await caches.open(bucket);
  const response = await cache.match(path(scope, name));
  if (!response) throw new Error('Missing portrait');
  return URL.createObjectURL(await response.blob());
}

export async function deletePortrait(scope: string, name: string) {
  const cache = await caches.open(bucket);
  await cache.delete(path(scope, name));
}

export async function readPreview(uri: string) {
  if (!uri.startsWith('blob:') && !uri.startsWith('data:image/jpeg;')) throw new Error('Invalid preview');
  return (await fetch(uri)).arrayBuffer();
}
