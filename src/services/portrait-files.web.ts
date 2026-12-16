// Keep binary web portraits in origin storage, outside the JSON snapshot.
const bucket = 'absurd-social-lab-portraits';
const path = (name: string) => '/character-portraits/' + name;

export async function keepPortrait(uri: string, name: string) {
  const bytes = await (await fetch(uri)).blob();
  const cache = await caches.open(bucket);
  await cache.put(path(name), new Response(bytes));
}

export async function openPortrait(name: string) {
  const cache = await caches.open(bucket);
  const response = await cache.match(path(name));
  if (!response) throw new Error('Missing portrait');
  return URL.createObjectURL(await response.blob());
}

export async function deletePortrait(name: string) {
  const cache = await caches.open(bucket);
  await cache.delete(path(name));
}
